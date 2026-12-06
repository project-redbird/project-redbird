
 // SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract EntitlementRegistry {

    address public immutable administrator;
    bool public registryLocked;

    uint256 public walletCount;
    uint256 public recordCount;
    uint256 public totalRights;

    struct Record {
        address wallet;
        uint8 vc;
        uint32 batch;
        uint256 allocation0;
        uint256 allocation1;
        uint256 bonus;
        uint256[4] claims;
    }

    mapping(address => Record[]) private records;
    mapping(address => uint256) private walletRights;
    mapping(bytes32 => bool) private registeredPackages;

    event RecordAdded(
        address indexed wallet,
        uint8 vc,
        uint32 batch,
        uint256 rights
    );

    event RegistryLocked(
        uint256 wallets,
        uint256 records,
        uint256 rights
    );

    constructor() {
        administrator = msg.sender;
    }

    modifier onlyAdministrator() {
        require(
            msg.sender == administrator,
            "Not administrator"
        );
        _;
    }

    modifier unlocked() {
        require(!registryLocked, "Registry locked");
        _;
    }

    function addRecords(
        Record[] calldata newRecords
    ) external onlyAdministrator unlocked {

        for (uint256 i = 0; i < newRecords.length; i++) {

            Record calldata r = newRecords[i];

            require(r.wallet != address(0), "Invalid wallet");
            require(r.vc >= 1 && r.vc <= 3, "Invalid VC");

            bytes32 packageId = keccak256(
                abi.encode(
                    r.wallet,
                    r.vc,
                    r.batch,
                    r.allocation0,
                    r.allocation1,
                    r.bonus
                )
            );

            require(
                !registeredPackages[packageId],
                "Duplicate package"
            );

            uint256 claimed;

            for (uint256 j = 0; j < 4; j++) {
                claimed += r.claims[j];
            }

            uint256 allocated =
                r.allocation0 +
                r.allocation1 +
                r.bonus;

            require(
                claimed <= allocated,
                "Claims exceed allocation"
            );

            uint256 rights = allocated - claimed;

            if (records[r.wallet].length == 0) {
                walletCount++;
            }

            registeredPackages[packageId] = true;
            records[r.wallet].push(r);

            walletRights[r.wallet] += rights;
            totalRights += rights;
            recordCount++;

            emit RecordAdded(
                r.wallet,
                r.vc,
                r.batch,
                rights
            );
        }
    }

    function getRecords(
        address wallet
    ) external view returns (Record[] memory) {
        return records[wallet];
    }

    function getRights(
        address wallet
    ) external view returns (uint256) {
        return walletRights[wallet];
    }

    function getRecordCount(
        address wallet
    ) external view returns (uint256) {
        return records[wallet].length;
    }

    function lockRegistry()
        external
        onlyAdministrator
        unlocked
    {
        registryLocked = true;

        emit RegistryLocked(
            walletCount,
            recordCount,
            totalRights
        );
    }
}
