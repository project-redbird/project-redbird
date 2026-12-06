// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {EIP712} from "@openzeppelin/contracts@5.0.2/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts@5.0.2/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts@5.0.2/utils/ReentrancyGuard.sol";

interface IPrimaryApprovalRegistry {
    struct Record { address wallet; uint8 vc; uint32 batch; uint256 allocation0; uint256 allocation1; uint256 bonus; uint256[4] claims; }
    function registryLocked() external view returns (bool);
    function totalRights() external view returns (uint256);
    function getRecords(address wallet) external view returns (Record[] memory);
}
interface IProvisionalApprovalRegistry {
    struct Record { bytes32 id; address original; address replacement; bool amountKnown; uint256 candidateWei; }
    function registryLocked() external view returns (bool);
    function getRecord(bytes32 id) external view returns (Record memory);
}

/// @notice Establishes additional Rights only; never mints tokens.
/// @dev Review candidate evidence off-chain: neither registry proves all historical facts.
contract ProvisionalApproval is EIP712, ReentrancyGuard {
    uint256 public constant RIGHTS_RESERVE = 100_000_000_000 ether;
    IPrimaryApprovalRegistry public immutable primary;
    IProvisionalApprovalRegistry public immutable provisional;
    address public immutable activationAuthority;
    uint256 public immutable approvalLimit;
    bool public activated;
    mapping(address => bool) public isSigner;
    mapping(bytes32 => bool) public approved;
    mapping(bytes32 => bool) public usedPackage;
    mapping(address => uint256) private approvedRights;
    uint256 public totalApprovedRights;

    struct Package { uint8 vc; uint32 batch; uint256 allocation0; uint256 allocation1; uint256 bonus; uint256 rights; }
    bytes32 public constant APPROVAL_TYPEHASH = keccak256("Approval(bytes32 candidateId,address recipient,bytes32 packagesHash,bytes32 evidenceHash,uint256 deadline)");
    event Activated(address signer1, address signer2, address signer3);
    event Approved(bytes32 indexed candidateId, address indexed recipient, uint256 rights, bytes32 evidenceHash, bytes32 packagesHash);

    constructor(address primaryAddress, address provisionalAddress, address authority)
        EIP712("Rightful Provisional Approval", "1") {
        require(authority != address(0), "Invalid authority");
        primary = IPrimaryApprovalRegistry(primaryAddress);
        provisional = IProvisionalApprovalRegistry(provisionalAddress);
        require(primary.registryLocked() && provisional.registryLocked(), "Registry not locked");
        approvalLimit = RIGHTS_RESERVE - primary.totalRights();
        activationAuthority = authority;
    }
    function activate(address a, address b, address c) external {
        require(msg.sender == activationAuthority && !activated, "Activation unavailable");
        require(a != address(0) && b != address(0) && c != address(0) && a != b && a != c && b != c, "Invalid signers");
        isSigner[a] = true; isSigner[b] = true; isSigner[c] = true;
        activated = true;
        emit Activated(a,b,c);
    }
    function getRights(address wallet) external view returns (uint256) { return approvedRights[wallet]; }
    function approvalDigest(bytes32 id, address recipient, bytes32 packagesHash, bytes32 evidenceHash, uint256 deadline) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(APPROVAL_TYPEHASH,id,recipient,packagesHash,evidenceHash,deadline)));
    }
    function approve(bytes32 id, address recipient, Package[] calldata packages, bytes32 evidenceHash, uint256 deadline, address[2] calldata signers, bytes[2] calldata signatures) external nonReentrant {
        require(activated && !approved[id], "Approval unavailable");
        require(block.timestamp <= deadline && evidenceHash != bytes32(0), "Invalid evidence or deadline");
        bytes32 packagesHash = keccak256(abi.encode(packages));
        bytes32 digest = approvalDigest(id,recipient,packagesHash,evidenceHash,deadline);
        require(signers[0] != signers[1], "Duplicate signer");
        for (uint256 i; i < 2; ++i) {
            require(isSigner[signers[i]] && SignatureChecker.isValidSignatureNow(signers[i],digest,signatures[i]), "Invalid signature");
        }
        IProvisionalApprovalRegistry.Record memory r = provisional.getRecord(id);
        require(r.original != address(0) && r.id == id, "Unknown candidate");
        require(recipient == r.original || (r.replacement != address(0) && recipient == r.replacement), "Invalid recipient");
        uint256 amount = _validatePackages(r, packages);
        require(totalApprovedRights + amount <= approvalLimit, "Approval limit exceeded");
        approved[id] = true;
        approvedRights[recipient] += amount;
        totalApprovedRights += amount;
        emit Approved(id,recipient,amount,evidenceHash,packagesHash);
    }
    function _validatePackages(IProvisionalApprovalRegistry.Record memory r, Package[] calldata packages) private returns (uint256 amount) {
        require(packages.length != 0, "No packages");
        if (r.amountKnown) require(packages.length == 1, "Expected one package");
        for (uint256 i; i < packages.length; ++i) {
            Package calldata p = packages[i];
            uint256 allocated = p.allocation0 + p.allocation1 + p.bonus;
            require(p.vc >= 1 && p.vc <= 3 && p.rights != 0 && p.rights <= allocated, "Invalid package");
            if (r.amountKnown) require(allocated == r.candidateWei, "Candidate amount mismatch");
            _reservePackage(r.original,p);
            if (r.replacement != address(0)) _reservePackage(r.replacement,p);
            amount += p.rights;
        }
    }
    function _reservePackage(address wallet, Package calldata p) private {
        bytes32 key = keccak256(abi.encode(wallet,p.vc,p.batch,p.allocation0,p.allocation1,p.bonus));
        require(!usedPackage[key], "Package already approved");
        IPrimaryApprovalRegistry.Record[] memory records = primary.getRecords(wallet);
        for (uint256 i; i < records.length; ++i) {
            IPrimaryApprovalRegistry.Record memory r = records[i];
            require(keccak256(abi.encode(wallet,r.vc,r.batch,r.allocation0,r.allocation1,r.bonus)) != key, "Package in primary registry");
        }
        usedPackage[key] = true;
    }
}
