#![cfg(test)]

use super::*;
use fips204::ml_dsa_65;
use fips204::traits::{KeyGen, SerDes, Signer};
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Ledger, MuxedAddress as _},
    token::{Client as TokenClient, StellarAssetClient},
    Address, BytesN, Env, MuxedAddress,
};

fn sign_ml_dsa_65(sk: &ml_dsa_65::PrivateKey, msg: &[u8]) -> [u8; 3309] {
    sk.try_sign(msg, PQ_CONTEXT)
        .expect("ML-DSA-65 signing failed")
}

fn build_freeze_msg(contract_id: &Address, nonce: u64, frozen: bool) -> alloc::vec::Vec<u8> {
    let mut out = alloc::vec::Vec::new();
    out.extend_from_slice(b"BELLVAULT|FREEZE|");
    let s = contract_id.to_string();
    let mut buf = [0u8; 64];
    let len = s.len() as usize;
    s.copy_into_slice(&mut buf[..len]);
    out.extend_from_slice(&buf[..len]);
    out.extend_from_slice(b"|");
    out.extend_from_slice(&nonce.to_be_bytes());
    out.push(if frozen { 1u8 } else { 0u8 });
    out
}

fn build_policy_msg(
    contract_id: &Address,
    nonce: u64,
    agent_id: u64,
    per_tx_limit: i128,
    window_limit: i128,
    active: bool,
) -> alloc::vec::Vec<u8> {
    let mut out = alloc::vec::Vec::new();
    out.extend_from_slice(b"BELLVAULT|POLICY|");
    let s = contract_id.to_string();
    let mut buf = [0u8; 64];
    let len = s.len() as usize;
    s.copy_into_slice(&mut buf[..len]);
    out.extend_from_slice(&buf[..len]);
    out.extend_from_slice(b"|");
    out.extend_from_slice(&nonce.to_be_bytes());
    out.extend_from_slice(&agent_id.to_be_bytes());
    out.extend_from_slice(&per_tx_limit.to_be_bytes());
    out.extend_from_slice(&window_limit.to_be_bytes());
    out.push(if active { 1u8 } else { 0u8 });
    out
}

extern crate alloc;

fn setup_env() -> (
    Env,
    Address,
    Address,
    Address,
    Address,
    Address,
    Address,
    ml_dsa_65::PrivateKey,
) {
    let env = Env::default();
    env.mock_all_auths();

    let owner = Address::generate(&env);
    let agent_op = Address::generate(&env);
    let merchant = Address::generate(&env);
    let attacker = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(token_admin);
    let token_addr = sac.address();
    StellarAssetClient::new(&env, &token_addr).mint(&owner, &1_000_000_000);

    let (pq_pk, pq_sk) = ml_dsa_65::KG::try_keygen().expect("keygen failed");
    let pk_bytes = BytesN::from_array(&env, &pq_pk.into_bytes());

    let contract_id = env.register(BellVault, ());
    let client = BellVaultClient::new(&env, &contract_id);
    client.init(&owner, &token_addr, &pk_bytes);

    (
        env,
        contract_id,
        owner,
        agent_op,
        merchant,
        attacker,
        token_addr,
        pq_sk,
    )
}

#[test]
fn test_muxed_deposit_and_x402_payment_flow() {
    let (env, contract_id, owner, agent_op, merchant, _attacker, token_addr, _pq_sk) = setup_env();
    let client = BellVaultClient::new(&env, &contract_id);
    let token = TokenClient::new(&env, &token_addr);

    // Register Agent #101 with 50_000_000 (5 XLM) per-tx cap and 100_000_000 (10 XLM) rolling window cap
    client.register_agent(
        &101u64,
        &symbol_short!("RESEARCH"),
        &agent_op,
        &50_000_000,
        &100_000_000,
        &100u32,
        &true,
        &merchant,
    );

    // CAP-0084: Deposit to the vault's W... Muxed Contract Address for agent_id 101
    let muxed_vault = MuxedAddress::new(contract_id.clone(), 101u64);
    let new_bal = client.deposit_muxed(&owner, &muxed_vault, &200_000_000);
    assert_eq!(new_bal, 200_000_000);
    assert_eq!(token.balance(&contract_id), 200_000_000);

    // Execute valid x402 payment of 15_000_000 (1.5 XLM)
    let invoice_hash = BytesN::from_array(&env, &[0xAB; 32]);
    let receipt = client.agent_pay(&101u64, &merchant, &15_000_000, &invoice_hash);
    assert_eq!(receipt.payment_id, 1);
    assert_eq!(receipt.agent_id, 101);
    assert_eq!(receipt.amount, 15_000_000);
    assert_eq!(token.balance(&merchant), 15_000_000);
    assert_eq!(client.get_agent(&101u64).balance, 185_000_000);

    // Verify receipt lookup works
    let stored = client.get_receipt(&invoice_hash).expect("receipt missing");
    assert_eq!(stored, receipt);
}

#[test]
fn test_guardrails_block_prompt_injection_attacks() {
    let (env, contract_id, owner, agent_op, merchant, attacker, _token_addr, _pq_sk) = setup_env();
    let client = BellVaultClient::new(&env, &contract_id);

    client.register_agent(
        &202u64,
        &symbol_short!("DATA_API"),
        &agent_op,
        &50_000_000,
        &80_000_000,
        &50u32,
        &true,
        &merchant,
    );

    let muxed = MuxedAddress::new(contract_id.clone(), 202u64);
    client.deposit_muxed(&owner, &muxed, &500_000_000);

    // Attack 1: Prompt injection tries to drain 250_000_000 (> per_tx_limit 50_000_000)
    let res_over_tx = client.try_agent_pay(
        &202u64,
        &merchant,
        &250_000_000,
        &BytesN::from_array(&env, &[1u8; 32]),
    );
    assert_eq!(res_over_tx, Err(Ok(VaultError::ExceedsPerTxLimit)));

    // Attack 2: Prompt injection tries to divert funds to attacker address
    let res_bad_recip = client.try_agent_pay(
        &202u64,
        &attacker,
        &10_000_000,
        &BytesN::from_array(&env, &[2u8; 32]),
    );
    assert_eq!(res_bad_recip, Err(Ok(VaultError::RecipientNotAllowed)));

    // Attack 3: Rapid-fire loop hits rolling window limit (50M + 40M > 80M window cap)
    client.agent_pay(
        &202u64,
        &merchant,
        &50_000_000,
        &BytesN::from_array(&env, &[3u8; 32]),
    );
    let res_window = client.try_agent_pay(
        &202u64,
        &merchant,
        &40_000_000,
        &BytesN::from_array(&env, &[4u8; 32]),
    );
    assert_eq!(res_window, Err(Ok(VaultError::ExceedsWindowLimit)));

    // Attack 4: Invoice replay blocked
    let res_replay = client.try_agent_pay(
        &202u64,
        &merchant,
        &10_000_000,
        &BytesN::from_array(&env, &[3u8; 32]),
    );
    assert_eq!(res_replay, Err(Ok(VaultError::InvoiceAlreadyPaid)));

    // After ledger window expires, spending resumes normally
    env.ledger().with_mut(|li| li.sequence_number += 55);
    let r2 = client.agent_pay(
        &202u64,
        &merchant,
        &40_000_000,
        &BytesN::from_array(&env, &[5u8; 32]),
    );
    assert_eq!(r2.amount, 40_000_000);
}

#[test]
fn test_post_quantum_mldsa65_freeze_and_policy_update() {
    let (env, contract_id, owner, agent_op, merchant, _attacker, _token_addr, pq_sk) = setup_env();
    let client = BellVaultClient::new(&env, &contract_id);

    client.register_agent(
        &303u64,
        &symbol_short!("COMPUTE"),
        &agent_op,
        &50_000_000,
        &200_000_000,
        &100u32,
        &false,
        &merchant,
    );
    let muxed = MuxedAddress::new(contract_id.clone(), 303u64);
    client.deposit_muxed(&owner, &muxed, &300_000_000);

    // Sign real FIPS 204 ML-DSA-65 emergency freeze command (nonce = 0)
    let freeze_msg = build_freeze_msg(&contract_id, 0, true);
    let freeze_sig = sign_ml_dsa_65(&pq_sk, &freeze_msg);
    let frozen = client.pq_set_freeze(&true, &0u64, &BytesN::from_array(&env, &freeze_sig));
    assert!(frozen);
    assert_eq!(client.get_config().pq_nonce, 1);

    // Agent payment must be rejected while globally frozen
    let blocked = client.try_agent_pay(
        &303u64,
        &merchant,
        &10_000_000,
        &BytesN::from_array(&env, &[9u8; 32]),
    );
    assert_eq!(blocked, Err(Ok(VaultError::VaultFrozen)));

    // Replay of nonce 0 must fail
    let replay = client.try_pq_set_freeze(&true, &0u64, &BytesN::from_array(&env, &freeze_sig));
    assert_eq!(replay, Err(Ok(VaultError::InvalidNonce)));

    // Sign PQ policy update with nonce = 1
    let policy_msg = build_policy_msg(&contract_id, 1, 303, 25_000_000, 100_000_000, true);
    let policy_sig = sign_ml_dsa_65(&pq_sk, &policy_msg);
    let updated = client.pq_update_policy(
        &303u64,
        &25_000_000,
        &100_000_000,
        &true,
        &1u64,
        &BytesN::from_array(&env, &policy_sig),
    );
    assert_eq!(updated.per_tx_limit, 25_000_000);
    assert_eq!(client.get_config().pq_nonce, 2);

    // Unfreeze with nonce = 2
    let unfreeze_msg = build_freeze_msg(&contract_id, 2, false);
    let unfreeze_sig = sign_ml_dsa_65(&pq_sk, &unfreeze_msg);
    assert!(!client.pq_set_freeze(&false, &2u64, &BytesN::from_array(&env, &unfreeze_sig)));
}

#[test]
#[should_panic]
fn test_tampered_mldsa65_signature_panics_on_chain() {
    let (env, contract_id, _owner, _agent_op, _merchant, _attacker, _token_addr, pq_sk) =
        setup_env();
    let client = BellVaultClient::new(&env, &contract_id);

    let freeze_msg = build_freeze_msg(&contract_id, 0, true);
    let mut bad_sig = sign_ml_dsa_65(&pq_sk, &freeze_msg);
    bad_sig[42] ^= 0xFF; // flip bits in the 3,309-byte ML-DSA-65 signature

    // Protocol 30 host function `ml_dsa_65_verify` MUST panic
    client.pq_set_freeze(&true, &0u64, &BytesN::from_array(&env, &bad_sig));
}

#[test]
fn test_pq_withdraw_recovers_funds_while_frozen() {
    let (env, contract_id, owner, agent_op, merchant, _attacker, token_addr, pq_sk) = setup_env();
    let client = BellVaultClient::new(&env, &contract_id);
    let token = TokenClient::new(&env, &token_addr);

    client.register_agent(
        &404u64,
        &symbol_short!("TREASURY"),
        &agent_op,
        &50_000_000,
        &200_000_000,
        &100u32,
        &false,
        &merchant,
    );
    let muxed = MuxedAddress::new(contract_id.clone(), 404u64);
    client.deposit_muxed(&owner, &muxed, &250_000_000);

    // Freeze vault with nonce 0
    let freeze_sig = sign_ml_dsa_65(&pq_sk, &build_freeze_msg(&contract_id, 0, true));
    assert!(client.pq_set_freeze(&true, &0u64, &BytesN::from_array(&env, &freeze_sig)));

    // Recover 100_000_000 stroops back to owner even while globally frozen (nonce 1)
    let mut w_msg = alloc::vec::Vec::new();
    w_msg.extend_from_slice(b"BELLVAULT|WITHDRAW|");
    let c_str = contract_id.to_string();
    let mut c_buf = [0u8; 64];
    c_str.copy_into_slice(&mut c_buf[..c_str.len() as usize]);
    w_msg.extend_from_slice(&c_buf[..c_str.len() as usize]);
    w_msg.extend_from_slice(b"|");
    w_msg.extend_from_slice(&1u64.to_be_bytes());
    w_msg.extend_from_slice(&404u64.to_be_bytes());
    let to_str = owner.to_string();
    let mut to_buf = [0u8; 64];
    to_str.copy_into_slice(&mut to_buf[..to_str.len() as usize]);
    w_msg.extend_from_slice(&to_buf[..to_str.len() as usize]);
    w_msg.extend_from_slice(&100_000_000i128.to_be_bytes());

    let before = token.balance(&owner);
    let w_sig = sign_ml_dsa_65(&pq_sk, &w_msg);
    let remaining = client.pq_withdraw(
        &404u64,
        &owner,
        &100_000_000,
        &1u64,
        &BytesN::from_array(&env, &w_sig),
    );
    assert_eq!(remaining, 150_000_000);
    assert_eq!(token.balance(&owner), before + 100_000_000);
    assert_eq!(client.get_config().pq_nonce, 2);
}
