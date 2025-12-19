pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract AuditFhe_Tool is ZamaEthereumConfig {
    
    struct AuditData {
        string auditId;                    
        euint32 encryptedAmount;        
        uint256 publicTaxRate;          
        uint256 publicThreshold;          
        string auditType;            
        address auditor;               
        uint256 timestamp;             
        uint32 decryptedAmount; 
        bool isCompliant; 
    }
    

    mapping(string => AuditData) public auditData;
    
    string[] public auditIds;
    
    event AuditDataCreated(string indexed auditId, address indexed auditor);
    event ComplianceVerified(string indexed auditId, uint32 decryptedAmount);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createAuditData(
        string calldata auditId,
        string calldata auditType,
        externalEuint32 encryptedAmount,
        bytes calldata inputProof,
        uint256 publicTaxRate,
        uint256 publicThreshold,
        string calldata description
    ) external {
        require(bytes(auditData[auditId].auditId).length == 0, "Audit data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedAmount, inputProof)), "Invalid encrypted input");
        
        auditData[auditId] = AuditData({
            auditId: auditId,
            encryptedAmount: FHE.fromExternal(encryptedAmount, inputProof),
            publicTaxRate: publicTaxRate,
            publicThreshold: publicThreshold,
            auditType: auditType,
            auditor: msg.sender,
            timestamp: block.timestamp,
            decryptedAmount: 0,
            isCompliant: false
        });
        
        FHE.allowThis(auditData[auditId].encryptedAmount);
        
        FHE.makePubliclyDecryptable(auditData[auditId].encryptedAmount);
        
        auditIds.push(auditId);
        
        emit AuditDataCreated(auditId, msg.sender);
    }
    
    function verifyCompliance(
        string calldata auditId, 
        bytes memory abiEncodedClearAmount,
        bytes memory decryptionProof
    ) external {
        require(bytes(auditData[auditId].auditId).length > 0, "Audit data does not exist");
        require(!auditData[auditId].isCompliant, "Compliance already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(auditData[auditId].encryptedAmount);
        
        FHE.checkSignatures(cts, abiEncodedClearAmount, decryptionProof);
        
        uint32 decodedAmount = abi.decode(abiEncodedClearAmount, (uint32));
        
        auditData[auditId].decryptedAmount = decodedAmount;
        auditData[auditId].isCompliant = true;
        
        emit ComplianceVerified(auditId, decodedAmount);
    }
    
    function getEncryptedAmount(string calldata auditId) external view returns (euint32) {
        require(bytes(auditData[auditId].auditId).length > 0, "Audit data does not exist");
        return auditData[auditId].encryptedAmount;
    }
    
    function getAuditData(string calldata auditId) external view returns (
        string memory auditType,
        uint256 publicTaxRate,
        uint256 publicThreshold,
        string memory description,
        address auditor,
        uint256 timestamp,
        bool isCompliant,
        uint32 decryptedAmount
    ) {
        require(bytes(auditData[auditId].auditId).length > 0, "Audit data does not exist");
        AuditData storage data = auditData[auditId];
        
        return (
            data.auditType,
            data.publicTaxRate,
            data.publicThreshold,
            data.auditType,
            data.auditor,
            data.timestamp,
            data.isCompliant,
            data.decryptedAmount
        );
    }
    
    function getAllAuditIds() external view returns (string[] memory) {
        return auditIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}