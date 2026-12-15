use soroban_sdk::{contracterror, contracttype, Address, BytesN, Symbol};

pub const PQ_CONTEXT: &[u8] = b"BELLVAULT_P30_MLDSA65_V1";

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VaultError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    VaultFrozen = 3,
    AgentNotFound = 4,
    AgentPaused = 5,
    InvalidAmount = 6,
    InsufficientAgentBalance = 7,
    ExceedsPerTxLimit = 8,
    ExceedsWindowLimit = 9,
    RecipientNotAllowed = 10,
    InvalidMuxedTarget = 11,
    MissingMuxId = 12,
    InvalidNonce = 13,
    AgentAlreadyExists = 14,
    InvoiceAlreadyPaid = 15,
    InvalidPolicyBounds = 16,
    Overflow = 17,
    Reentrancy = 18,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultConfig {
    pub owner: Address,
    pub pq_pubkey: BytesN<1952>,
    pub token: Address,
    pub frozen: bool,
    pub pq_nonce: u64,
    pub total_deposited: i128,
    pub total_spent: i128,
    pub payment_count: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentPolicy {
    pub agent_id: u64,
    pub label: Symbol,
    pub operator: Address,
    pub balance: i128,
    pub per_tx_limit: i128,
    pub window_limit: i128,
    pub window_ledgers: u32,
    pub window_start_ledger: u32,
    pub window_spent: i128,
    pub total_spent: i128,
    pub tx_count: u64,
    pub active: bool,
    pub restrict_recipient: bool,
    pub allowed_recipient: Address,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PaymentReceipt {
    pub payment_id: u64,
    pub agent_id: u64,
    pub recipient: Address,
    pub amount: i128,
    pub resource_hash: BytesN<32>,
    pub ledger: u32,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    AgentIds,
    Agent(u64),
    Receipt(BytesN<32>),
    RecentReceipts,
    Lock,
}
