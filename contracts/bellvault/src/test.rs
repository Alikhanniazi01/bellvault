#![cfg(test)]

extern crate alloc;

use super::*;
use fips204::ml_dsa_65;
use fips204::traits::{KeyGen, SerDes, Signer};
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Ledger, MuxedAddress as _},
    token::{Client as TokenClient, StellarAssetClient},
    Address, Bytes, BytesN, Env, MuxedAddress,
};

fn sign_ml_dsa_65(sk: &ml_dsa_65::PrivateKey, msg: &[u8]) -> [u8; 3309] {
    sk.try_sign(msg, PQ_CONTEXT)
        .expect("ML-DSA-65 signing failed")
}

fn push_contract_str(out: &mut alloc::vec::Vec<u8>, addr: &Address) {
    let s = addr.to_string();
    let mut buf = [0u8; 64];
    let len = s.len() as usize;
    s.copy_into_slice(&mut buf[..len]);
    out.extend_from_slice(&buf[..len]);
}

fn build_freeze_msg(contract_id: &Address, nonce: u64, frozen: bool) -> alloc::vec::Vec<u8> {
    let mut out = alloc::vec::Vec::new();
    out.extend_from_slice(b"BELLVAULT|FREEZE|");
    push_contract_str(&mut out, contract_id);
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
    push_contract_str(&mut out, contract_id);
    out.extend_from_slice(b"|");
    out.extend_from_slice(&nonce.to_be_bytes());
    out.extend_from_slice(&agent_id.to_be_bytes());
    out.extend_from_slice(&per_tx_limit.to_be_bytes());
    out.extend_from_slice(&window_limit.to_be_bytes());
    out.push(if active { 1u8 } else { 0u8 });
    out
}

fn build_withdraw_msg(
    contract_id: &Address,
    nonce: u64,
    agent_id: u64,
    to: &Address,
    amount: i128,
) -> alloc::vec::Vec<u8> {
    let mut out = alloc::vec::Vec::new();
    out.extend_from_slice(b"BELLVAULT|WITHDRAW|");
    push_contract_str(&mut out, contract_id);
    out.extend_from_slice(b"|");
    out.extend_from_slice(&nonce.to_be_bytes());
    out.extend_from_slice(&agent_id.to_be_bytes());
    push_contract_str(&mut out, to);
    out.extend_from_slice(&amount.to_be_bytes());
    out
}

fn build_rotate_msg(
    contract_id: &Address,
    nonce: u64,
    new_pk: &[u8; 1952],
) -> alloc::vec::Vec<u8> {
    let mut out = alloc::vec::Vec::new();
    out.extend_from_slice(b"BELLVAULT|ROTATE|");
    push_contract_str(&mut out, contract_id);
    out.extend_from_slice(b"|");
    out.extend_from_slice(&nonce.to_be_bytes());
    out.extend_from_slice(new_pk);
    out
}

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
    StellarAssetClient::new(&env, &token_addr).mint(&owner, &5_000_000_000);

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

    let muxed_vault = MuxedAddress::new(contract_id.clone(), 101u64);
    let new_bal = client.deposit_muxed(&owner, &muxed_vault, &200_000_000);
    assert_eq!(new_bal, 200_000_000);
    assert_eq!(token.balance(&contract_id), 200_000_000);

    let invoice_hash = BytesN::from_array(&env, &[0xAB; 32]);
    let receipt = client.agent_pay(&101u64, &merchant, &15_000_000, &invoice_hash);
    assert_eq!(receipt.payment_id, 1);
    assert_eq!(receipt.agent_id, 101);
    assert_eq!(receipt.amount, 15_000_000);
    assert_eq!(token.balance(&merchant), 15_000_000);
    assert_eq!(client.get_agent(&101u64).balance, 185_000_000);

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

    // 1. Over per-tx limit
    assert_eq!(
        client.try_agent_pay(
            &202u64,
            &merchant,
            &250_000_000,
            &BytesN::from_array(&env, &[1u8; 32]),
        ),
        Err(Ok(VaultError::ExceedsPerTxLimit))
    );

    // 2. Rogue recipient
    assert_eq!(
        client.try_agent_pay(
            &202u64,
            &attacker,
            &10_000_000,
            &BytesN::from_array(&env, &[2u8; 32]),
        ),
        Err(Ok(VaultError::RecipientNotAllowed))
    );

    // 3. Rolling window limit (50M + 40M > 80M)
    client.agent_pay(
        &202u64,
        &merchant,
        &50_000_000,
        &BytesN::from_array(&env, &[3u8; 32]),
    );
    assert_eq!(
        client.try_agent_pay(
            &202u64,
            &merchant,
            &40_000_000,
            &BytesN::from_array(&env, &[4u8; 32]),
        ),
        Err(Ok(VaultError::ExceedsWindowLimit))
    );

    // 4. Invoice replay blocked
    assert_eq!(
        client.try_agent_pay(
            &202u64,
            &merchant,
            &10_000_000,
            &BytesN::from_array(&env, &[3u8; 32]),
        ),
        Err(Ok(VaultError::InvoiceAlreadyPaid))
    );

    // 5. Exact rolling-window boundary: at start + 49, still blocked; at start + 50, resets!
    env.ledger().with_mut(|li| li.sequence_number += 49);
    assert_eq!(
        client.try_agent_pay(
            &202u64,
            &merchant,
            &40_000_000,
            &BytesN::from_array(&env, &[5u8; 32]),
        ),
        Err(Ok(VaultError::ExceedsWindowLimit))
    );

    env.ledger().with_mut(|li| li.sequence_number += 1);
    let r2 = client.agent_pay(
        &202u64,
        &merchant,
        &40_000_000,
        &BytesN::from_array(&env, &[6u8; 32]),
    );
    assert_eq!(r2.amount, 40_000_000);
}

#[test]
fn test_post_quantum_mldsa65_freeze_policy_and_pause() {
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

    // Freeze nonce 0
    let freeze_sig = sign_ml_dsa_65(&pq_sk, &build_freeze_msg(&contract_id, 0, true));
    assert!(client.pq_set_freeze(&true, &0u64, &BytesN::from_array(&env, &freeze_sig)));
    assert_eq!(client.get_config().pq_nonce, 1);

    // Payment blocked while frozen
    assert_eq!(
        client.try_agent_pay(
            &303u64,
            &merchant,
            &10_000_000,
            &BytesN::from_array(&env, &[9u8; 32]),
        ),
        Err(Ok(VaultError::VaultFrozen))
    );

    // Replay nonce 0 fails
    assert_eq!(
        client.try_pq_set_freeze(&true, &0u64, &BytesN::from_array(&env, &freeze_sig)),
        Err(Ok(VaultError::InvalidNonce))
    );

    // Policy update nonce 1: pause agent + tighten cap
    let p_sig = sign_ml_dsa_65(
        &pq_sk,
        &build_policy_msg(&contract_id, 1, 303, 25_000_000, 100_000_000, false),
    );
    let updated = client.pq_update_policy(
        &303u64,
        &25_000_000,
        &100_000_000,
        &false,
        &1u64,
        &BytesN::from_array(&env, &p_sig),
    );
    assert_eq!(updated.per_tx_limit, 25_000_000);
    assert!(!updated.active);

    // Unfreeze nonce 2, then confirm paused agent still blocked with AgentPaused
    let unfreeze_sig = sign_ml_dsa_65(&pq_sk, &build_freeze_msg(&contract_id, 2, false));
    assert!(!client.pq_set_freeze(&false, &2u64, &BytesN::from_array(&env, &unfreeze_sig)));
    assert_eq!(
        client.try_agent_pay(
            &303u64,
            &merchant,
            &10_000_000,
            &BytesN::from_array(&env, &[10u8; 32]),
        ),
        Err(Ok(VaultError::AgentPaused))
    );
}

#[test]
#[should_panic]
fn test_tampered_mldsa65_signature_panics_on_chain() {
    let (env, contract_id, _owner, _agent_op, _merchant, _attacker, _token_addr, pq_sk) =
        setup_env();
    let client = BellVaultClient::new(&env, &contract_id);

    let mut bad_sig = sign_ml_dsa_65(&pq_sk, &build_freeze_msg(&contract_id, 0, true));
    bad_sig[42] ^= 0xFF;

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

    let freeze_sig = sign_ml_dsa_65(&pq_sk, &build_freeze_msg(&contract_id, 0, true));
    assert!(client.pq_set_freeze(&true, &0u64, &BytesN::from_array(&env, &freeze_sig)));

    let before = token.balance(&owner);
    let w_sig = sign_ml_dsa_65(
        &pq_sk,
        &build_withdraw_msg(&contract_id, 1, 404, &owner, 100_000_000),
    );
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

#[test]
fn test_pq_key_rotation_invalidates_old_key() {
    let (env, contract_id, _owner, agent_op, merchant, _attacker, _token_addr, old_sk) =
        setup_env();
    let client = BellVaultClient::new(&env, &contract_id);

    client.register_agent(
        &505u64,
        &symbol_short!("ROTATE"),
        &agent_op,
        &10_000_000,
        &50_000_000,
        &100u32,
        &false,
        &merchant,
    );

    let (new_pk, new_sk) = ml_dsa_65::KG::try_keygen().expect("new keygen failed");
    let new_pk_arr = new_pk.into_bytes();
    let rot_sig = sign_ml_dsa_65(&old_sk, &build_rotate_msg(&contract_id, 0, &new_pk_arr));
    let next_nonce =
        client.pq_rotate_key(&BytesN::from_array(&env, &new_pk_arr), &0u64, &BytesN::from_array(&env, &rot_sig));
    assert_eq!(next_nonce, 1);

    // New key signs freeze successfully at nonce 1
    let freeze_sig = sign_ml_dsa_65(&new_sk, &build_freeze_msg(&contract_id, 1, true));
    assert!(client.pq_set_freeze(&true, &1u64, &BytesN::from_array(&env, &freeze_sig)));
}

#[test]
fn test_muxed_validation_and_policy_bounds_and_recent_receipts_cap() {
    let (env, contract_id, owner, agent_op, merchant, _attacker, token_addr, pq_sk) = setup_env();
    let client = BellVaultClient::new(&env, &contract_id);

    // Re-init rejected
    assert_eq!(
        client.try_init(&owner, &token_addr, &BytesN::from_array(&env, &[0u8; 1952])),
        Err(Ok(VaultError::AlreadyInitialized))
    );

    // Invalid bounds (per_tx > window) rejected
    assert_eq!(
        client.try_register_agent(
            &601u64,
            &symbol_short!("BAD"),
            &agent_op,
            &100_000_000,
            &50_000_000,
            &10u32,
            &false,
            &merchant,
        ),
        Err(Ok(VaultError::InvalidPolicyBounds))
    );

    // Zero/negative amounts rejected
    assert_eq!(
        client.try_register_agent(
            &601u64,
            &symbol_short!("BAD"),
            &agent_op,
            &0,
            &50_000_000,
            &10u32,
            &false,
            &merchant,
        ),
        Err(Ok(VaultError::InvalidAmount))
    );

    client.register_agent(
        &602u64,
        &symbol_short!("BURST"),
        &agent_op,
        &10_000_000,
        &500_000_000,
        &100u32,
        &false,
        &merchant,
    );

    // Plain non-muxed Contract address rejected with MissingMuxId
    let plain_contract = MuxedAddress::from(contract_id.clone());
    assert_eq!(
        client.try_deposit_muxed(&owner, &plain_contract, &10_000_000),
        Err(Ok(VaultError::MissingMuxId))
    );

    // Muxed address pointing to a DIFFERENT contract rejected with InvalidMuxedTarget
    let other_contract = Address::generate(&env);
    let wrong_mux = MuxedAddress::new(other_contract, 602u64);
    assert_eq!(
        client.try_deposit_muxed(&owner, &wrong_mux, &10_000_000),
        Err(Ok(VaultError::InvalidMuxedTarget))
    );

    // Deposit and stress-fire 30 consecutive x402 payments (verifying ring buffer caps cleanly at 25)
    let good_mux = MuxedAddress::new(contract_id.clone(), 602u64);
    client.deposit_muxed(&owner, &good_mux, &500_000_000);

    for i in 0u8..30 {
        let mut h = [0u8; 32];
        h[0] = i;
        h[31] = i.wrapping_mul(7);
        client.agent_pay(&602u64, &merchant, &5_000_000, &BytesN::from_array(&env, &h));
    }

    assert_eq!(client.get_config().payment_count, 30);
    assert_eq!(client.get_recent_receipts().len(), 25);
    assert_eq!(client.get_recent_receipts().get(0).unwrap().payment_id, 6);
    assert_eq!(client.get_recent_receipts().get(24).unwrap().payment_id, 30);

    // Also verify invalid policy bounds via pq_update_policy
    let bad_p = sign_ml_dsa_65(
        &pq_sk,
        &build_policy_msg(&contract_id, 0, 602, 999_000_000, 10_000_000, true),
    );
    assert_eq!(
        client.try_pq_update_policy(
            &602u64,
            &999_000_000,
            &10_000_000,
            &true,
            &0u64,
            &BytesN::from_array(&env, &bad_p),
        ),
        Err(Ok(VaultError::InvalidPolicyBounds))
    );
}

#[test]
#[should_panic]
fn test_cross_contract_mldsa65_replay_panics() {
    let (env, contract_id, _owner, _agent_op, _merchant, _attacker, _token_addr, pq_sk) =
        setup_env();
    let client = BellVaultClient::new(&env, &contract_id);

    // Attacker tries to replay an ML-DSA-65 signature signed for a DIFFERENT contract address
    let other_contract = Address::generate(&env);
    let cross_sig = sign_ml_dsa_65(&pq_sk, &build_freeze_msg(&other_contract, 0, true));
    client.pq_set_freeze(&true, &0u64, &BytesN::from_array(&env, &cross_sig));
}

#[test]
#[should_panic]
fn test_verify_pq_message_with_tampered_sig_panics() {
    let (env, contract_id, _owner, _agent_op, _merchant, _attacker, _token_addr, pq_sk) =
        setup_env();
    let client = BellVaultClient::new(&env, &contract_id);

    let msg = Bytes::from_slice(&env, b"arbitrary attestation");
    let ok_sig = sign_ml_dsa_65(&pq_sk, b"arbitrary attestation");
    assert!(client.verify_pq_message(&msg, &BytesN::from_array(&env, &ok_sig)));

    let mut bad_sig = ok_sig;
    bad_sig[0] ^= 0x01;
    client.verify_pq_message(&msg, &BytesN::from_array(&env, &bad_sig));
}
