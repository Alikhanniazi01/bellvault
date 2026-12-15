#![no_std]

mod types;

#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contractevent, contractimpl, token, Address, Bytes, BytesN, Env, MuxedAddress,
    String, Symbol, Vec,
};
pub use types::{AgentPolicy, DataKey, PaymentReceipt, VaultConfig, VaultError, PQ_CONTEXT};

const MAX_RECENT_RECEIPTS: u32 = 25;
const INSTANCE_LIFETIME_THRESHOLD: u32 = 17_280; // ~1 day at 5s/ledger
const INSTANCE_BUMP_AMOUNT: u32 = 518_400; // ~30 days
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_AMOUNT: u32 = 518_400;

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultInitEvent {
    pub token: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentRegisteredEvent {
    #[topic]
    pub agent_id: u64,
    pub label: Symbol,
    pub per_tx_limit: i128,
    pub window_limit: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MuxedDepositEvent {
    #[topic]
    pub agent_id: u64,
    pub from: Address,
    pub mux_strkey: String,
    pub amount: i128,
    pub new_balance: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct X402PaymentEvent {
    #[topic]
    pub agent_id: u64,
    pub recipient: Address,
    pub amount: i128,
    pub resource_hash: BytesN<32>,
    pub ledger: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PqFreezeEvent {
    pub frozen: bool,
    pub pq_nonce: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PqPolicyEvent {
    #[topic]
    pub agent_id: u64,
    pub per_tx_limit: i128,
    pub window_limit: i128,
    pub active: bool,
    pub pq_nonce: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PqWithdrawEvent {
    #[topic]
    pub agent_id: u64,
    pub to: Address,
    pub amount: i128,
    pub remaining_balance: i128,
    pub pq_nonce: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PqRotateKeyEvent {
    pub pq_nonce: u64,
}

#[contract]
pub struct BellVault;

fn acquire_lock(env: &Env) -> Result<(), VaultError> {
    if env.storage().temporary().has(&DataKey::Lock) {
        return Err(VaultError::Reentrancy);
    }
    env.storage().temporary().set(&DataKey::Lock, &true);
    Ok(())
}

fn release_lock(env: &Env) {
    env.storage().temporary().remove(&DataKey::Lock);
}

fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_LIFETIME_THRESHOLD, INSTANCE_BUMP_AMOUNT);
}

fn load_config(env: &Env) -> Result<VaultConfig, VaultError> {
    let cfg = env
        .storage()
        .instance()
        .get(&DataKey::Config)
        .ok_or(VaultError::NotInitialized)?;
    bump_instance(env);
    Ok(cfg)
}

fn save_config(env: &Env, cfg: &VaultConfig) {
    env.storage().instance().set(&DataKey::Config, cfg);
    bump_instance(env);
}

fn load_agent(env: &Env, agent_id: u64) -> Result<AgentPolicy, VaultError> {
    let key = DataKey::Agent(agent_id);
    let agent = env
        .storage()
        .persistent()
        .get(&key)
        .ok_or(VaultError::AgentNotFound)?;
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_LIFETIME_THRESHOLD, PERSISTENT_BUMP_AMOUNT);
    Ok(agent)
}

fn save_agent(env: &Env, agent: &AgentPolicy) {
    let key = DataKey::Agent(agent.agent_id);
    env.storage().persistent().set(&key, agent);
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_LIFETIME_THRESHOLD, PERSISTENT_BUMP_AMOUNT);
}

/// Builds the canonical domain-bound prefix:
/// `b"BELLVAULT|" || action || b"|" || contract_strkey_utf8 || b"|" || nonce_be`
fn build_pq_prefix(env: &Env, action: &[u8], nonce: u64) -> Bytes {
    let mut msg = Bytes::new(env);
    msg.extend_from_slice(b"BELLVAULT|");
    msg.extend_from_slice(action);
    msg.extend_from_slice(b"|");
    let contract_str = env.current_contract_address().to_string();
    msg.append(&contract_str.to_bytes());
    msg.extend_from_slice(b"|");
    msg.extend_from_slice(&nonce.to_be_bytes());
    msg
}

fn verify_pq_sig(env: &Env, pq_pubkey: &BytesN<1952>, msg: &Bytes, signature: &BytesN<3309>) {
    let context = Bytes::from_slice(env, PQ_CONTEXT);
    env.crypto()
        .ml_dsa_65_verify(pq_pubkey, msg, signature, &context);
}

#[contractimpl]
impl BellVault {
    /// Initializes BellVault with an operational owner, SEP-41 token (e.g. XLM SAC),
    /// and a NIST FIPS 204 ML-DSA-65 (1,952-byte) post-quantum governance public key.
    pub fn init(
        env: Env,
        owner: Address,
        token: Address,
        pq_pubkey: BytesN<1952>,
    ) -> Result<(), VaultError> {
        if env.storage().instance().has(&DataKey::Config) {
            return Err(VaultError::AlreadyInitialized);
        }
        owner.require_auth();

        let cfg = VaultConfig {
            owner,
            pq_pubkey,
            token: token.clone(),
            frozen: false,
            pq_nonce: 0,
            total_deposited: 0,
            total_spent: 0,
            payment_count: 0,
        };
        save_config(&env, &cfg);
        env.storage()
            .instance()
            .set(&DataKey::AgentIds, &Vec::<u64>::new(&env));
        env.storage()
            .instance()
            .set(&DataKey::RecentReceipts, &Vec::<PaymentReceipt>::new(&env));

        VaultInitEvent { token }.publish(&env);
        Ok(())
    }

    /// Registers a new virtual agent sub-account mapped to CAP-0084 muxed ID `agent_id`.
    #[allow(clippy::too_many_arguments)]
    pub fn register_agent(
        env: Env,
        agent_id: u64,
        label: Symbol,
        operator: Address,
        per_tx_limit: i128,
        window_limit: i128,
        window_ledgers: u32,
        restrict_recipient: bool,
        allowed_recipient: Address,
    ) -> Result<AgentPolicy, VaultError> {
        let cfg = load_config(&env)?;
        cfg.owner.require_auth();

        if per_tx_limit <= 0 || window_limit <= 0 || window_ledgers == 0 {
            return Err(VaultError::InvalidAmount);
        }
        if per_tx_limit > window_limit {
            return Err(VaultError::InvalidPolicyBounds);
        }
        if env.storage().persistent().has(&DataKey::Agent(agent_id)) {
            return Err(VaultError::AgentAlreadyExists);
        }

        let policy = AgentPolicy {
            agent_id,
            label: label.clone(),
            operator,
            balance: 0,
            per_tx_limit,
            window_limit,
            window_ledgers,
            window_start_ledger: env.ledger().sequence(),
            window_spent: 0,
            total_spent: 0,
            tx_count: 0,
            active: true,
            restrict_recipient,
            allowed_recipient,
        };
        save_agent(&env, &policy);

        let mut ids: Vec<u64> = env
            .storage()
            .instance()
            .get(&DataKey::AgentIds)
            .unwrap_or_else(|| Vec::new(&env));
        ids.push_back(agent_id);
        env.storage().instance().set(&DataKey::AgentIds, &ids);
        bump_instance(&env);

        AgentRegisteredEvent {
            agent_id,
            label,
            per_tx_limit,
            window_limit,
        }
        .publish(&env);
        Ok(policy)
    }

    /// CAP-0084: Deposits funds into a specific agent's virtual sub-account using its
    /// Protocol 30 Muxed Contract Address (`W...` strkey).
    ///
    /// One contract holds all pooled reserves while routing credits deterministically by `u64` mux ID.
    pub fn deposit_muxed(
        env: Env,
        from: Address,
        vault_subaccount: MuxedAddress,
        amount: i128,
    ) -> Result<i128, VaultError> {
        acquire_lock(&env)?;
        let res = (|| -> Result<i128, VaultError> {
            if amount <= 0 {
                return Err(VaultError::InvalidAmount);
            }
            from.require_auth();

            let mut cfg = load_config(&env)?;

            if vault_subaccount.address() != env.current_contract_address() {
                return Err(VaultError::InvalidMuxedTarget);
            }
            let agent_id = vault_subaccount.id().ok_or(VaultError::MissingMuxId)?;
            let mut agent = load_agent(&env, agent_id)?;

            let new_balance = agent.balance.checked_add(amount).ok_or(VaultError::Overflow)?;
            let new_total_deposited = cfg
                .total_deposited
                .checked_add(amount)
                .ok_or(VaultError::Overflow)?;

            // Effects before interaction
            agent.balance = new_balance;
            cfg.total_deposited = new_total_deposited;
            save_agent(&env, &agent);
            save_config(&env, &cfg);

            let token_client = token::Client::new(&env, &cfg.token);
            token_client.transfer(&from, &env.current_contract_address(), &amount);

            MuxedDepositEvent {
                agent_id,
                from,
                mux_strkey: vault_subaccount.to_strkey(),
                amount,
                new_balance,
            }
            .publish(&env);
            Ok(new_balance)
        })();
        release_lock(&env);
        res
    }

    /// Executes an x402 micropayment from an AI agent's isolated muxed sub-account.
    ///
    /// Enforces on-chain: global freeze, agent active status, per-transaction cap,
    /// rolling ledger-window cap, optional recipient allowlist, balance, and invoice replay protection.
    pub fn agent_pay(
        env: Env,
        agent_id: u64,
        recipient: Address,
        amount: i128,
        resource_hash: BytesN<32>,
    ) -> Result<PaymentReceipt, VaultError> {
        acquire_lock(&env)?;
        let res = (|| -> Result<PaymentReceipt, VaultError> {
            if amount <= 0 {
                return Err(VaultError::InvalidAmount);
            }

            let mut cfg = load_config(&env)?;
            if cfg.frozen {
                return Err(VaultError::VaultFrozen);
            }

            let mut agent = load_agent(&env, agent_id)?;
            agent.operator.require_auth();

            if !agent.active {
                return Err(VaultError::AgentPaused);
            }
            if agent.restrict_recipient && recipient != agent.allowed_recipient {
                return Err(VaultError::RecipientNotAllowed);
            }
            if amount > agent.per_tx_limit {
                return Err(VaultError::ExceedsPerTxLimit);
            }
            if amount > agent.balance {
                return Err(VaultError::InsufficientAgentBalance);
            }

            let receipt_key = DataKey::Receipt(resource_hash.clone());
            if env.storage().persistent().has(&receipt_key) {
                return Err(VaultError::InvoiceAlreadyPaid);
            }

            let current_ledger = env.ledger().sequence();
            if current_ledger >= agent.window_start_ledger.saturating_add(agent.window_ledgers) {
                agent.window_start_ledger = current_ledger;
                agent.window_spent = 0;
            }
            let next_window_spent = agent
                .window_spent
                .checked_add(amount)
                .ok_or(VaultError::Overflow)?;
            if next_window_spent > agent.window_limit {
                return Err(VaultError::ExceedsWindowLimit);
            }

            let next_balance = agent
                .balance
                .checked_sub(amount)
                .ok_or(VaultError::InsufficientAgentBalance)?;
            let next_agent_spent = agent
                .total_spent
                .checked_add(amount)
                .ok_or(VaultError::Overflow)?;
            let next_cfg_spent = cfg
                .total_spent
                .checked_add(amount)
                .ok_or(VaultError::Overflow)?;
            let next_payment_count = cfg
                .payment_count
                .checked_add(1)
                .ok_or(VaultError::Overflow)?;

            // Effects before external token transfer
            agent.balance = next_balance;
            agent.window_spent = next_window_spent;
            agent.total_spent = next_agent_spent;
            agent.tx_count = agent.tx_count.saturating_add(1);

            cfg.total_spent = next_cfg_spent;
            cfg.payment_count = next_payment_count;

            let receipt = PaymentReceipt {
                payment_id: next_payment_count,
                agent_id,
                recipient: recipient.clone(),
                amount,
                resource_hash: resource_hash.clone(),
                ledger: current_ledger,
            };

            save_agent(&env, &agent);
            save_config(&env, &cfg);
            env.storage().persistent().set(&receipt_key, &receipt);
            env.storage().persistent().extend_ttl(
                &receipt_key,
                PERSISTENT_LIFETIME_THRESHOLD,
                PERSISTENT_BUMP_AMOUNT,
            );

            let mut recent: Vec<PaymentReceipt> = env
                .storage()
                .instance()
                .get(&DataKey::RecentReceipts)
                .unwrap_or_else(|| Vec::new(&env));
            recent.push_back(receipt.clone());
            if recent.len() > MAX_RECENT_RECEIPTS {
                recent.pop_front();
            }
            env.storage()
                .instance()
                .set(&DataKey::RecentReceipts, &recent);

            let token_client = token::Client::new(&env, &cfg.token);
            token_client.transfer(&env.current_contract_address(), &recipient, &amount);

            X402PaymentEvent {
                agent_id,
                recipient,
                amount,
                resource_hash,
                ledger: current_ledger,
            }
            .publish(&env);

            Ok(receipt)
        })();
        release_lock(&env);
        res
    }

    /// CAP-0087: Post-Quantum (FIPS 204 ML-DSA-65) emergency kill-switch / unfreeze.
    ///
    /// Verified natively on-chain by Stellar Protocol 30's `ml_dsa_65_verify` host function.
    pub fn pq_set_freeze(
        env: Env,
        frozen: bool,
        nonce: u64,
        signature: BytesN<3309>,
    ) -> Result<bool, VaultError> {
        let mut cfg = load_config(&env)?;
        if nonce != cfg.pq_nonce {
            return Err(VaultError::InvalidNonce);
        }

        let mut msg = build_pq_prefix(&env, b"FREEZE", nonce);
        msg.push_back(if frozen { 1u8 } else { 0u8 });

        verify_pq_sig(&env, &cfg.pq_pubkey, &msg, &signature);

        cfg.pq_nonce = cfg.pq_nonce.checked_add(1).ok_or(VaultError::Overflow)?;
        cfg.frozen = frozen;
        save_config(&env, &cfg);

        PqFreezeEvent {
            frozen,
            pq_nonce: cfg.pq_nonce,
        }
        .publish(&env);
        Ok(frozen)
    }

    /// CAP-0087: Post-Quantum (FIPS 204 ML-DSA-65) policy update for any agent sub-account.
    pub fn pq_update_policy(
        env: Env,
        agent_id: u64,
        per_tx_limit: i128,
        window_limit: i128,
        active: bool,
        nonce: u64,
        signature: BytesN<3309>,
    ) -> Result<AgentPolicy, VaultError> {
        if per_tx_limit <= 0 || window_limit <= 0 {
            return Err(VaultError::InvalidAmount);
        }
        if per_tx_limit > window_limit {
            return Err(VaultError::InvalidPolicyBounds);
        }
        let mut cfg = load_config(&env)?;
        if nonce != cfg.pq_nonce {
            return Err(VaultError::InvalidNonce);
        }
        let mut agent = load_agent(&env, agent_id)?;

        let mut msg = build_pq_prefix(&env, b"POLICY", nonce);
        msg.extend_from_slice(&agent_id.to_be_bytes());
        msg.extend_from_slice(&per_tx_limit.to_be_bytes());
        msg.extend_from_slice(&window_limit.to_be_bytes());
        msg.push_back(if active { 1u8 } else { 0u8 });

        verify_pq_sig(&env, &cfg.pq_pubkey, &msg, &signature);

        cfg.pq_nonce = cfg.pq_nonce.checked_add(1).ok_or(VaultError::Overflow)?;
        agent.per_tx_limit = per_tx_limit;
        agent.window_limit = window_limit;
        agent.active = active;

        save_config(&env, &cfg);
        save_agent(&env, &agent);

        PqPolicyEvent {
            agent_id,
            per_tx_limit,
            window_limit,
            active,
            pq_nonce: cfg.pq_nonce,
        }
        .publish(&env);
        Ok(agent)
    }

    /// CAP-0087: Post-Quantum (FIPS 204 ML-DSA-65) treasury withdrawal / recovery.
    /// Works even when the vault is globally frozen so the PQ owner can always recover funds.
    pub fn pq_withdraw(
        env: Env,
        agent_id: u64,
        to: Address,
        amount: i128,
        nonce: u64,
        signature: BytesN<3309>,
    ) -> Result<i128, VaultError> {
        acquire_lock(&env)?;
        let res = (|| -> Result<i128, VaultError> {
            if amount <= 0 {
                return Err(VaultError::InvalidAmount);
            }
            let mut cfg = load_config(&env)?;
            if nonce != cfg.pq_nonce {
                return Err(VaultError::InvalidNonce);
            }
            let mut agent = load_agent(&env, agent_id)?;
            if amount > agent.balance {
                return Err(VaultError::InsufficientAgentBalance);
            }

            let mut msg = build_pq_prefix(&env, b"WITHDRAW", nonce);
            msg.extend_from_slice(&agent_id.to_be_bytes());
            msg.append(&to.to_string().to_bytes());
            msg.extend_from_slice(&amount.to_be_bytes());

            verify_pq_sig(&env, &cfg.pq_pubkey, &msg, &signature);

            let next_balance = agent
                .balance
                .checked_sub(amount)
                .ok_or(VaultError::InsufficientAgentBalance)?;
            cfg.pq_nonce = cfg.pq_nonce.checked_add(1).ok_or(VaultError::Overflow)?;
            agent.balance = next_balance;

            // Effects before interaction
            save_config(&env, &cfg);
            save_agent(&env, &agent);

            let token_client = token::Client::new(&env, &cfg.token);
            token_client.transfer(&env.current_contract_address(), &to, &amount);

            PqWithdrawEvent {
                agent_id,
                to,
                amount,
                remaining_balance: next_balance,
                pq_nonce: cfg.pq_nonce,
            }
            .publish(&env);
            Ok(next_balance)
        })();
        release_lock(&env);
        res
    }

    /// CAP-0087: Rotates the vault's ML-DSA-65 governance public key, authorized by the current PQ key.
    pub fn pq_rotate_key(
        env: Env,
        new_pq_pubkey: BytesN<1952>,
        nonce: u64,
        signature: BytesN<3309>,
    ) -> Result<u64, VaultError> {
        let mut cfg = load_config(&env)?;
        if nonce != cfg.pq_nonce {
            return Err(VaultError::InvalidNonce);
        }

        let mut msg = build_pq_prefix(&env, b"ROTATE", nonce);
        msg.append(&Bytes::from(new_pq_pubkey.clone()));

        verify_pq_sig(&env, &cfg.pq_pubkey, &msg, &signature);

        cfg.pq_nonce = cfg.pq_nonce.checked_add(1).ok_or(VaultError::Overflow)?;
        cfg.pq_pubkey = new_pq_pubkey;
        save_config(&env, &cfg);

        PqRotateKeyEvent {
            pq_nonce: cfg.pq_nonce,
        }
        .publish(&env);
        Ok(cfg.pq_nonce)
    }

    /// Read-only helper to verify an arbitrary ML-DSA-65 signature against the vault's PQ key.
    pub fn verify_pq_message(
        env: Env,
        message: Bytes,
        signature: BytesN<3309>,
    ) -> Result<bool, VaultError> {
        let cfg = load_config(&env)?;
        verify_pq_sig(&env, &cfg.pq_pubkey, &message, &signature);
        Ok(true)
    }

    /// Returns the global vault configuration & accounting summary.
    pub fn get_config(env: Env) -> Result<VaultConfig, VaultError> {
        load_config(&env)
    }

    /// Returns an agent sub-account's policy and live balances.
    pub fn get_agent(env: Env, agent_id: u64) -> Result<AgentPolicy, VaultError> {
        load_agent(&env, agent_id)
    }

    /// Returns all registered agent mux IDs.
    pub fn list_agent_ids(env: Env) -> Vec<u64> {
        bump_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::AgentIds)
            .unwrap_or_else(|| Vec::new(&env))
    }

    /// Looks up a verified x402 payment receipt by its SHA-256 resource/invoice hash.
    pub fn get_receipt(env: Env, resource_hash: BytesN<32>) -> Option<PaymentReceipt> {
        let key = DataKey::Receipt(resource_hash);
        let res = env.storage().persistent().get(&key);
        if res.is_some() {
            env.storage().persistent().extend_ttl(
                &key,
                PERSISTENT_LIFETIME_THRESHOLD,
                PERSISTENT_BUMP_AMOUNT,
            );
        }
        res
    }

    /// Returns up to the 25 most recent x402 payment receipts.
    pub fn get_recent_receipts(env: Env) -> Vec<PaymentReceipt> {
        bump_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::RecentReceipts)
            .unwrap_or_else(|| Vec::new(&env))
    }
}
