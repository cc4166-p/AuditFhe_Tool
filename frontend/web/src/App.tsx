import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface AuditData {
  id: string;
  name: string;
  encryptedValue: number;
  taxCompliance: number;
  anomalyCount: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified?: boolean;
  decryptedValue?: number;
}

interface AuditStat {
  totalAudits: number;
  verifiedAudits: number;
  avgCompliance: number;
  totalAnomalies: number;
  fheProtected: number;
}

interface OperationHistory {
  id: number;
  type: string;
  timestamp: number;
  details: string;
  status: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [audits, setAudits] = useState<AuditData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingAudit, setCreatingAudit] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newAuditData, setNewAuditData] = useState({ 
    name: "", 
    payroll: "", 
    compliance: "", 
    anomalies: "",
    description: ""
  });
  const [selectedAudit, setSelectedAudit] = useState<AuditData | null>(null);
  const [decryptedData, setDecryptedData] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [searchTerm, setSearchTerm] = useState("");
  const [operationHistory, setOperationHistory] = useState<OperationHistory[]>([]);
  const [filterVerified, setFilterVerified] = useState<boolean | null>(null);
  const [filterCompliance, setFilterCompliance] = useState<number>(0);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        console.log('Initializing FHEVM for payroll audit...');
        await initialize();
        console.log('FHEVM initialized successfully');
        addOperationHistory("FHEVM Initialized", "System initialized for encrypted operations");
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const addOperationHistory = (type: string, details: string, status: string = "completed") => {
    const newOp: OperationHistory = {
      id: Date.now(),
      type,
      timestamp: Date.now(),
      details,
      status
    };
    setOperationHistory(prev => [newOp, ...prev.slice(0, 9)]);
  };

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setAudits([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const auditsList: AuditData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          auditsList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: 0,
            taxCompliance: Number(businessData.publicValue1) || 0,
            anomalyCount: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp) * 1000,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading audit data:', e);
        }
      }
      
      setAudits(auditsList);
      addOperationHistory("Data Loaded", `Loaded ${auditsList.length} audit records`);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load audit data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setAudits([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create audits" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initialization in progress" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createAudit = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingAudit(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating audit with FHE encryption..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      const payrollValue = parseInt(newAuditData.payroll) || 0;
      const businessId = `audit-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, payrollValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newAuditData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newAuditData.compliance) || 0,
        parseInt(newAuditData.anomalies) || 0,
        newAuditData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Audit created successfully!" });
      addOperationHistory("Audit Created", newAuditData.name, "success");
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewAuditData({ name: "", payroll: "", compliance: "", anomalies: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Creation failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      addOperationHistory("Audit Creation Failed", errorMessage, "error");
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingAudit(false); 
    }
  };

  const handleDecryptClick = async (auditId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(auditId);
  };

  const decryptData = async (auditId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(auditId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        addOperationHistory("Data Verified", `Audit ${auditId} already verified`, "success");
        
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(auditId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(auditId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      addOperationHistory("Data Decrypted", `Audit ${auditId}: ${clearValue}`, "success");
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data is already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      addOperationHistory("Decryption Failed", `Audit ${auditId}`, "error");
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const checkAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (contract) {
        const available = await contract.isAvailable();
        if (available) {
          setTransactionStatus({ 
            visible: true, 
            status: "success", 
            message: "Contract is available" 
          });
          addOperationHistory("Contract Check", "Contract availability verified", "success");
        }
      }
    } catch (error) {
      console.error('Availability check failed:', error);
    } finally {
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
    }
  };

  const calculateStats = (): AuditStat => {
    const totalAudits = audits.length;
    const verifiedAudits = audits.filter(a => a.isVerified).length;
    const avgCompliance = audits.length > 0 
      ? audits.reduce((sum, a) => sum + a.taxCompliance, 0) / audits.length 
      : 0;
    const totalAnomalies = audits.reduce((sum, a) => sum + a.anomalyCount, 0);
    const fheProtected = audits.length;

    return {
      totalAudits,
      verifiedAudits,
      avgCompliance,
      totalAnomalies,
      fheProtected
    };
  };

  const filteredAudits = audits.filter(audit => {
    const matchesSearch = audit.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         audit.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         audit.id.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesVerified = filterVerified === null ? true : audit.isVerified === filterVerified;
    const matchesCompliance = filterCompliance === 0 ? true : audit.taxCompliance >= filterCompliance;
    
    return matchesSearch && matchesVerified && matchesCompliance;
  });

  const renderDashboard = () => {
    const stats = calculateStats();
    
    return (
      <div className="dashboard-panels">
        <div className="stat-card">
          <div className="stat-icon">📊</div>
          <div className="stat-content">
            <h3>Total Audits</h3>
            <div className="stat-value">{stats.totalAudits}</div>
            <div className="stat-label">FHE Protected</div>
          </div>
        </div>
        
        <div className="stat-card">
          <div className="stat-icon">✅</div>
          <div className="stat-content">
            <h3>Verified</h3>
            <div className="stat-value">{stats.verifiedAudits}/{stats.totalAudits}</div>
            <div className="stat-label">On-chain Verified</div>
          </div>
        </div>
        
        <div className="stat-card">
          <div className="stat-icon">📈</div>
          <div className="stat-content">
            <h3>Avg Compliance</h3>
            <div className="stat-value">{stats.avgCompliance.toFixed(1)}/10</div>
            <div className="stat-label">Tax Compliance Score</div>
          </div>
        </div>
        
        <div className="stat-card">
          <div className="stat-icon">⚠️</div>
          <div className="stat-content">
            <h3>Anomalies</h3>
            <div className="stat-value">{stats.totalAnomalies}</div>
            <div className="stat-label">Total Detected</div>
          </div>
        </div>
      </div>
    );
  };

  const renderComplianceChart = () => {
    const stats = calculateStats();
    const complianceLevels = [0, 0, 0, 0, 0];
    
    audits.forEach(audit => {
      if (audit.taxCompliance >= 8) complianceLevels[4]++;
      else if (audit.taxCompliance >= 6) complianceLevels[3]++;
      else if (audit.taxCompliance >= 4) complianceLevels[2]++;
      else if (audit.taxCompliance >= 2) complianceLevels[1]++;
      else complianceLevels[0]++;
    });
    
    const maxCount = Math.max(...complianceLevels) || 1;
    
    return (
      <div className="compliance-chart">
        <h3>Tax Compliance Distribution</h3>
        <div className="chart-bars">
          {complianceLevels.map((count, index) => (
            <div key={index} className="chart-bar-container">
              <div className="chart-bar-label">{index*2}-{index*2+1}</div>
              <div className="chart-bar-bg">
                <div 
                  className="chart-bar-fill" 
                  style={{ height: `${(count / maxCount) * 100}%` }}
                >
                  <span className="chart-bar-value">{count}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="chart-labels">
          <span>0-1</span>
          <span>2-3</span>
          <span>4-5</span>
          <span>6-7</span>
          <span>8-10</span>
        </div>
      </div>
    );
  };

  const renderFHEProcess = () => {
    return (
      <div className="fhe-process">
        <div className="process-step">
          <div className="step-number">1</div>
          <div className="step-content">
            <h4>FHE Encryption</h4>
            <p>Payroll data encrypted with FHE</p>
          </div>
        </div>
        <div className="process-arrow">→</div>
        <div className="process-step">
          <div className="step-number">2</div>
          <div className="step-content">
            <h4>On-chain Storage</h4>
            <p>Encrypted data stored on blockchain</p>
          </div>
        </div>
        <div className="process-arrow">→</div>
        <div className="process-step">
          <div className="step-number">3</div>
          <div className="step-content">
            <h4>Zero-knowledge Verification</h4>
            <p>Audit without exposing data</p>
          </div>
        </div>
        <div className="process-arrow">→</div>
        <div className="process-step">
          <div className="step-number">4</div>
          <div className="step-content">
            <h4>Compliance Report</h4>
            <p>Generate anonymous reports</p>
          </div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="loading-spinner"></div>
      <p>Loading Confidential Payroll Audit Tool...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Confidential Payroll Audit</h1>
          <p>FHE Powered Compliance Verification</p>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={checkAvailability} 
            className="availability-btn"
          >
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
          >
            + New Audit
          </button>
          <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
        </div>
      </header>
      
      <div className="main-layout">
        <nav className="sidebar">
          <div className="sidebar-section">
            <h3>Navigation</h3>
            <ul>
              <li className={activeTab === "dashboard" ? "active" : ""} onClick={() => setActiveTab("dashboard")}>
                <span>📊 Dashboard</span>
              </li>
              <li className={activeTab === "audits" ? "active" : ""} onClick={() => setActiveTab("audits")}>
                <span>📋 Audit Records</span>
              </li>
              <li className={activeTab === "charts" ? "active" : ""} onClick={() => setActiveTab("charts")}>
                <span>📈 Analytics</span>
              </li>
              <li className={activeTab === "history" ? "active" : ""} onClick={() => setActiveTab("history")}>
                <span>🕐 Operation History</span>
              </li>
              <li className={activeTab === "compliance" ? "active" : ""} onClick={() => setActiveTab("compliance")}>
                <span>✅ Compliance</span>
              </li>
            </ul>
          </div>
          
          <div className="sidebar-section">
            <h3>FHE Status</h3>
            <div className="fhe-status">
              <div className={`status-indicator ${isInitialized ? "active" : "inactive"}`}>
                {isInitialized ? "🟢" : "🔴"} FHE Ready
              </div>
              <div className={`status-indicator ${isConnected ? "active" : "inactive"}`}>
                {isConnected ? "🟢" : "🔴"} Wallet Connected
              </div>
            </div>
          </div>
        </nav>
        
        <main className="content-area">
          {activeTab === "dashboard" && (
            <>
              {renderDashboard()}
              
              <div className="content-section">
                <h2>FHE Encryption Process</h2>
                {renderFHEProcess()}
              </div>
              
              <div className="content-section">
                <h2>Recent Audit Operations</h2>
                <div className="operations-grid">
                  {operationHistory.slice(0, 4).map(op => (
                    <div key={op.id} className="operation-card">
                      <div className="operation-type">{op.type}</div>
                      <div className="operation-details">{op.details}</div>
                      <div className="operation-time">
                        {new Date(op.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                      </div>
                      <div className={`operation-status ${op.status}`}>{op.status}</div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
          
          {activeTab === "audits" && (
            <div className="content-section">
              <div className="section-header">
                <h2>Audit Records</h2>
                <div className="header-actions">
                  <div className="search-box">
                    <input
                      type="text"
                      placeholder="Search audits..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                    <span>🔍</span>
                  </div>
                  <button 
                    onClick={loadData} 
                    className="refresh-btn" 
                    disabled={isRefreshing}
                  >
                    {isRefreshing ? "Refreshing..." : "Refresh"}
                  </button>
                </div>
              </div>
              
              <div className="filters">
                <div className="filter-group">
                  <label>Verification Status:</label>
                  <select 
                    value={filterVerified === null ? "all" : filterVerified.toString()} 
                    onChange={(e) => setFilterVerified(e.target.value === "all" ? null : e.target.value === "true")}
                  >
                    <option value="all">All</option>
                    <option value="true">Verified Only</option>
                    <option value="false">Unverified Only</option>
                  </select>
                </div>
                <div className="filter-group">
                  <label>Min Compliance:</label>
                  <select 
                    value={filterCompliance} 
                    onChange={(e) => setFilterCompliance(parseInt(e.target.value))}
                  >
                    <option value="0">All</option>
                    <option value="5">5+</option>
                    <option value="7">7+</option>
                    <option value="9">9+</option>
                  </select>
                </div>
              </div>
              
              <div className="audits-list">
                {filteredAudits.length === 0 ? (
                  <div className="no-data">
                    <p>No audit records found</p>
                    <button 
                      className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                      onClick={handleCreateClick}
                      title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
                    >
                      Create First Audit
                    </button>
                  </div>
                ) : filteredAudits.map((audit, index) => (
                  <div 
                    className={`audit-item ${selectedAudit?.id === audit.id ? "selected" : ""} ${audit.isVerified ? "verified" : "unverified"}`} 
                    key={index}
                    onClick={() => setSelectedAudit(audit)}
                  >
                    <div className="audit-header">
                      <div className="audit-title">{audit.name}</div>
                      <div className={`audit-status ${audit.isVerified ? "verified" : "pending"}`}>
                        {audit.isVerified ? "✅ Verified" : "⏳ Pending"}
                      </div>
                    </div>
                    <div className="audit-details">
                      <span>Compliance: {audit.taxCompliance}/10</span>
                      <span>Anomalies: {audit.anomalyCount}</span>
                      <span>{new Date(audit.timestamp).toLocaleDateString()}</span>
                    </div>
                    <div className="audit-description">{audit.description}</div>
                    <div className="audit-creator">Auditor: {audit.creator.substring(0, 6)}...{audit.creator.substring(38)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          {activeTab === "charts" && (
            <div className="content-section">
              <h2>Analytics Dashboard</h2>
              {renderComplianceChart()}
              
              <div className="stats-grid">
                <div className="stat-box">
                  <h3>Audit Distribution</h3>
                  <div className="distribution-chart">
                    {audits.map((audit, i) => (
                      <div 
                        key={i} 
                        className="distribution-bar"
                        style={{ 
                          height: `${Math.min(100, (audit.taxCompliance * 10))}%`,
                          backgroundColor: audit.isVerified ? "#0066cc" : "#99ccff"
                        }}
                        title={`${audit.name}: ${audit.taxCompliance}/10`}
                      ></div>
                    ))}
                  </div>
                </div>
                
                <div className="stat-box">
                  <h3>Verification Status</h3>
                  <div className="verification-chart">
                    {audits.length > 0 && (
                      <div className="pie-chart">
                        <div 
                          className="pie-segment verified"
                          style={{ 
                            '--percentage': `${(audits.filter(a => a.isVerified).length / audits.length) * 100}%` as any 
                          } as React.CSSProperties}
                        ></div>
                        <div className="pie-center">
                          <div className="pie-value">{audits.filter(a => a.isVerified).length}/{audits.length}</div>
                          <div className="pie-label">Verified</div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
          
          {activeTab === "history" && (
            <div className="content-section">
              <h2>Operation History</h2>
              <div className="history-table">
                <div className="table-header">
                  <div>Type</div>
                  <div>Details</div>
                  <div>Time</div>
                  <div>Status</div>
                </div>
                {operationHistory.length === 0 ? (
                  <div className="no-history">No operations recorded</div>
                ) : (
                  operationHistory.map(op => (
                    <div key={op.id} className="table-row">
                      <div>{op.type}</div>
                      <div>{op.details}</div>
                      <div>{new Date(op.timestamp).toLocaleString()}</div>
                      <div className={`status-${op.status}`}>{op.status}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
          
          {activeTab === "compliance" && (
            <div className="content-section">
              <h2>Compliance Verification</h2>
              <div className="compliance-grid">
                {audits.map(audit => (
                  <div key={audit.id} className="compliance-card">
                    <div className="card-header">
                      <h3>{audit.name}</h3>
                      <div className={`compliance-badge ${audit.taxCompliance >= 7 ? "compliant" : "non-compliant"}`}>
                        {audit.taxCompliance >= 7 ? "Compliant" : "Review Needed"}
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="compliance-score">
                        Score: <span>{audit.taxCompliance}/10</span>
                      </div>
                      <div className="anomaly-count">
                        Anomalies: <span>{audit.anomalyCount}</span>
                      </div>
                      <div className="verification-status">
                        FHE Verification: <span>{audit.isVerified ? "✅ Verified" : "🔒 Encrypted"}</span>
                      </div>
                      {audit.isVerified && audit.decryptedValue && (
                        <div className="decrypted-value">
                          Payroll: <span>${audit.decryptedValue.toLocaleString()}</span>
                        </div>
                      )}
                    </div>
                    <div className="card-footer">
                      <button 
                        onClick={() => handleDecryptClick(audit.id)}
                        disabled={!isConnected || audit.isVerified}
                        className="verify-btn"
                      >
                        {audit.isVerified ? "Verified" : "Verify Payroll"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>New Payroll Audit</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">×</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE Encryption Notice</strong>
                <p>Payroll data will be encrypted with FHE (Integer only)</p>
              </div>
              
              <div className="form-group">
                <label>Audit Name *</label>
                <input 
                  type="text" 
                  value={newAuditData.name} 
                  onChange={(e) => setNewAuditData({...newAuditData, name: e.target.value})} 
                  placeholder="Enter audit name..." 
                />
              </div>
              
              <div className="form-group">
                <label>Total Payroll (Integer) *</label>
                <input 
                  type="number" 
                  value={newAuditData.payroll} 
                  onChange={(e) => setNewAuditData({...newAuditData, payroll: e.target.value})} 
                  placeholder="Enter payroll amount..." 
                  min="0"
                />
                <div className="input-note">FHE Encrypted Integer</div>
              </div>
              
              <div className="form-group">
                <label>Tax Compliance Score (1-10) *</label>
                <input 
                  type="number" 
                  min="1" 
                  max="10" 
                  value={newAuditData.compliance} 
                  onChange={(e) => setNewAuditData({...newAuditData, compliance: e.target.value})} 
                  placeholder="Enter compliance score..." 
                />
              </div>
              
              <div className="form-group">
                <label>Anomaly Count *</label>
                <input 
                  type="number" 
                  min="0" 
                  value={newAuditData.anomalies} 
                  onChange={(e) => setNewAuditData({...newAuditData, anomalies: e.target.value})} 
                  placeholder="Enter anomaly count..." 
                />
              </div>
              
              <div className="form-group">
                <label>Description</label>
                <input 
                  type="text" 
                  value={newAuditData.description} 
                  onChange={(e) => setNewAuditData({...newAuditData, description: e.target.value})} 
                  placeholder="Enter description..." 
                />
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createAudit} 
                disabled={creatingAudit || isEncrypting || !newAuditData.name || !newAuditData.payroll || !newAuditData.compliance || !newAuditData.anomalies} 
                className="submit-btn"
              >
                {creatingAudit || isEncrypting ? "Encrypting..." : "Create Audit"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedAudit && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Audit Details</h2>
              <button onClick={() => setSelectedAudit(null)} className="close-modal">×</button>
            </div>
            
            <div className="modal-body">
              <div className="audit-info">
                <div className="info-row">
                  <span>Name:</span>
                  <strong>{selectedAudit.name}</strong>
                </div>
                <div className="info-row">
                  <span>Auditor:</span>
                  <strong>{selectedAudit.creator.substring(0, 6)}...{selectedAudit.creator.substring(38)}</strong>
                </div>
                <div className="info-row">
                  <span>Date:</span>
                  <strong>{new Date(selectedAudit.timestamp).toLocaleDateString()}</strong>
                </div>
                <div className="info-row">
                  <span>Compliance Score:</span>
                  <strong>{selectedAudit.taxCompliance}/10</strong>
                </div>
                <div className="info-row">
                  <span>Anomaly Count:</span>
                  <strong>{selectedAudit.anomalyCount}</strong>
                </div>
                <div className="info-row">
                  <span>Description:</span>
                  <div>{selectedAudit.description}</div>
                </div>
              </div>
              
              <div className="data-section">
                <h3>FHE Protected Payroll</h3>
                <div className="data-display">
                  <div className="data-label">Payroll Amount:</div>
                  <div className="data-content">
                    {selectedAudit.isVerified && selectedAudit.decryptedValue ? 
                      `${selectedAudit.decryptedValue} (Verified)` : 
                      decryptedData !== null ? 
                      `${decryptedData} (Decrypted)` : 
                      "🔒 Encrypted with FHE"
                    }
                  </div>
                  {!isConnected ? (
                    <button className="decrypt-btn disabled" title="Connect wallet to decrypt">
                      Connect Wallet
                    </button>
                  ) : !isInitialized ? (
                    <button className="decrypt-btn disabled" title="FHEVM initializing">
                      Initializing...
                    </button>
                  ) : (
                    <button 
                      className={`decrypt-btn ${(selectedAudit.isVerified || decryptedData !== null) ? 'decrypted' : ''}`}
                      onClick={() => handleDecryptClick(selectedAudit.id)}
                      disabled={isDecrypting}
                    >
                      {isDecrypting ? "Decrypting..." : 
                       selectedAudit.isVerified ? "Verified" : 
                       decryptedData !== null ? "Re-decrypt" : 
                       "Decrypt Payroll"}
                    </button>
                  )}
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setSelectedAudit(null)} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-notice">
          <div className={`transaction-content ${transactionStatus.status}`}>
            {transactionStatus.status === "pending" && <div className="spinner"></div>}
            {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
            {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;