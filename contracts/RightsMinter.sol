// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {EIP712} from "@openzeppelin/contracts@5.0.2/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts@5.0.2/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts@5.0.2/utils/ReentrancyGuard.sol";

interface IEntitlementRegistry {
    function registryLocked() external view returns (bool);
    function getRights(address wallet) external view returns (uint256);
}

interface IApprovedRights {
    function primary() external view returns (address);
    function getRights(address wallet) external view returns (uint256);
}

interface IRightsToken {
    function mintRights(address wallet, uint256 amount) external;
}

/// @notice Exercises historical Rights without changing the entitlement registry.
/// @dev Amounts are expressed in token base units (18 decimals for RTFL).
contract RightsMinter is EIP712, ReentrancyGuard {
    IEntitlementRegistry public immutable registry;
    IRightsToken public immutable token;
    IApprovedRights public immutable provisionalApproval;

    mapping(address => uint256) private mintedRights;
    mapping(address => uint256) public nonces;
    uint256 public totalMintedRights;

    bytes32 public constant CLAIM_TYPEHASH = keccak256(
        "Claim(address wallet,uint256 amount,uint256 nonce,uint256 deadline)"
    );

    event RightsClaimed(address indexed wallet, address indexed submitter,
        uint256 amount, uint256 cumulativeMinted);
    event NonceInvalidated(address indexed wallet, uint256 newNonce);

    constructor(address registryAddress, address tokenAddress, address approvalAddress)
        EIP712("Rightful Rights Minter", "1")
    {
        require(registryAddress.code.length != 0, "Invalid registry");
        require(tokenAddress.code.length != 0, "Invalid token");
        require(registryAddress != tokenAddress, "Identical contracts");
        require(approvalAddress.code.length != 0, "Invalid approval");
        require(approvalAddress != registryAddress && approvalAddress != tokenAddress, "Identical contracts");
        registry = IEntitlementRegistry(registryAddress);
        provisionalApproval = IApprovedRights(approvalAddress);
        require(provisionalApproval.primary() == registryAddress, "Approval registry mismatch");
        token = IRightsToken(tokenAddress);
        require(registry.registryLocked(), "Registry not locked");
    }

    function getTotalRights(address wallet) public view returns (uint256) {
        return registry.getRights(wallet) + provisionalApproval.getRights(wallet);
    }

    function getMintedRights(address wallet) external view returns (uint256) {
        return mintedRights[wallet];
    }

    function getRemainingRights(address wallet) public view returns (uint256) {
        return getTotalRights(wallet) - mintedRights[wallet];
    }

    function claim(uint256 amount) external nonReentrant {
        _claim(msg.sender, amount);
    }

    /// @notice Anyone may relay a valid authorization; tokens go only to wallet.
    function claimFor(address wallet, uint256 amount, uint256 deadline,
        bytes calldata signature) external nonReentrant
    {
        require(wallet != address(0), "Invalid wallet");
        require(block.timestamp <= deadline, "Authorization expired");
        uint256 nonce = nonces[wallet];
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(
            CLAIM_TYPEHASH, wallet, amount, nonce, deadline
        )));
        require(SignatureChecker.isValidSignatureNow(wallet, digest, signature),
            "Invalid signature");
        nonces[wallet] = nonce + 1;
        _claim(wallet, amount);
    }

    /// @notice Cancel the currently outstanding sponsored authorization.
    function invalidateNonce() external nonReentrant {
        uint256 newNonce = ++nonces[msg.sender];
        emit NonceInvalidated(msg.sender, newNonce);
    }

    function _claim(address wallet, uint256 amount) private {
        require(amount != 0, "Zero amount");
        require(amount <= getRemainingRights(wallet), "Exceeds remaining Rights");
        mintedRights[wallet] += amount;
        totalMintedRights += amount;
        token.mintRights(wallet, amount);
        emit RightsClaimed(wallet, msg.sender, amount, mintedRights[wallet]);
    }
}
