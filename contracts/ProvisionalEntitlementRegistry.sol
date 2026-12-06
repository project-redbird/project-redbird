// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;
/// @notice Candidate registry only. No minting or approval authority in this version.
contract ProvisionalEntitlementRegistry {
    address public immutable administrator;
    bool public registryLocked;
    uint256 public recordCount;
    struct Record { bytes32 id; address original; address replacement; bool amountKnown; uint256 candidateWei; }
    mapping(bytes32 => Record) private records;
    mapping(address => bytes32[]) private walletIds;
    event CandidateAdded(bytes32 indexed id, address indexed original, address indexed replacement);
    event RegistryLocked(uint256 count);
    constructor() { administrator = msg.sender; }
    function addRecords(Record[] calldata batch) external {
        require(msg.sender == administrator && !registryLocked, "Import unavailable");
        for (uint256 i; i < batch.length; ++i) {
            Record calldata r = batch[i];
            require(r.id != bytes32(0) && records[r.id].original == address(0), "Duplicate or invalid ID");
            require(r.original != address(0), "Invalid wallet");
            require(r.amountKnown ? r.replacement == address(0) : (r.replacement != address(0) && r.replacement != r.original && r.candidateWei == 0), "Invalid candidate");
            records[r.id] = r;
            walletIds[r.original].push(r.id);
            if (r.replacement != address(0)) walletIds[r.replacement].push(r.id);
            ++recordCount;
            emit CandidateAdded(r.id, r.original, r.replacement);
        }
    }
    function getRecord(bytes32 id) external view returns (Record memory) { return records[id]; }
    function getIds(address wallet) external view returns (bytes32[] memory) { return walletIds[wallet]; }
    function lockRegistry() external {
        require(msg.sender == administrator && !registryLocked && recordCount == 265, "Cannot lock");
        registryLocked = true; emit RegistryLocked(recordCount);
    }
}
