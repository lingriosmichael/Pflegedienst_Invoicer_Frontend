import React, { useState, useEffect } from "react";
import { apiFetch } from "../api";
import { API_BASE_URL } from "../config";
import {
  Box,
  Card,
  Typography,
  CircularProgress,
  Alert,
  Stack,
  Container,
  TextField,
  Chip,
  Tabs,
  Tab,
  Grid,
} from "@mui/material";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

interface Patient {
  id: string;
  name: string;
}

interface ChartData {
  month: string;
  SGBXI: number;
  Entleistung: number;
}

interface BillingSummary {
  month: string;
  SGBXI: number;
  Entleistung: number;
  SGBV: number;
  Verhinderungspflege: number;
  Beratungsbesuche: number;
  [key: string]: string | number; // For any additional event types
}

interface SgbvRow {
  month: string;
  invoice_count: number;
  total_amount: number;
}

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props;

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`tabpanel-${index}`}
      aria-labelledby={`tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ p: 2 }}>{children}</Box>}
    </div>
  );
}

export default function AiAnalyticsScreen() {
  const [tabValue, setTabValue] = useState(0);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [selectedPatients, setSelectedPatients] = useState<Patient[]>([]);
  const [chartData, setChartData] = useState<Map<string, ChartData[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [_loadingPatient, setLoadingPatient] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filteredSuggestions, setFilteredSuggestions] = useState<Patient[]>([]);
  
  // Tab data
  const [billingSummary, setBillingSummary] = useState<BillingSummary[]>([]);
  const [sgbvData, setSgbvData] = useState<SgbvRow[]>([]);
  const [verhinderungspflegeData, setVerhinderungspflegeData] = useState<SgbvRow[]>([]);
  const [sgbxiData, setSgbxiData] = useState<SgbvRow[]>([]);
  const [tabLoading, setTabLoading] = useState(false);
  
  // Year selection for all tabs
  const [selectedBillingSummaryYear, setSelectedBillingSummaryYear] = useState<string | null>(null);
  const [selectedSgbxiYear, setSelectedSgbxiYear] = useState<string | null>(null);
  const [selectedSgbvYear, setSelectedSgbvYear] = useState<string | null>(null);
  const [selectedVerhinderungspflegeYear, setSelectedVerhinderungspflegeYear] = useState<string | null>(null);
  
  // Sub-tab for SGB XI & Entlastungsleistungen (0 = Übersicht, 1 = Patientensuche)
  const [sgbxiSubTab, setSgbxiSubTab] = useState(0);
  const [sgbvSubTab, setSgbvSubTab] = useState(0);
  const [verhinderungspflegeSubTab, setVerhinderungspflegeSubTab] = useState(0);
  const [consultationsSubTab, setConsultationsSubTab] = useState(0);
  
  // Patient-specific search for SGB V and Verhinderungspflege
  const [sgbvSearchInput, setSgbvSearchInput] = useState("");
  const [sgbvFilteredSuggestions, setSgbvFilteredSuggestions] = useState<Patient[]>([]);
  const [selectedSgbvPatient, setSelectedSgbvPatient] = useState<Patient | null>(null);
  const [sgbvPatientData, setSgbvPatientData] = useState<SgbvRow[]>([]);
  const [sgbvPatientLoading, setSgbvPatientLoading] = useState(false);
  
  const [verhinderungspflegeSearchInput, setVerhinderungspflegeSearchInput] = useState("");
  const [verhinderungspflegeFilteredSuggestions, setVerhinderungspflegeFilteredSuggestions] = useState<Patient[]>([]);
  const [selectedVerhinderungspflegePatient, setSelectedVerhinderungspflegePatient] = useState<Patient | null>(null);
  const [verhinderungspflegePatientData, setVerhinderungspflegePatientData] = useState<SgbvRow[]>([]);
  const [verhinderungspflegePatientLoading, setVerhinderungspflegePatientLoading] = useState(false);
  
  // Consultations tab
  const [consultationsData, setConsultationsData] = useState<SgbvRow[]>([]);
  const [ausbildungspauschaleData, setAusbildungspauschaleData] = useState<SgbvRow[]>([]);
  const [selectedConsultationYear, setSelectedConsultationYear] = useState<string | null>(null);
  const [selectedAusbildungspauschaleYear, setSelectedAusbildungspauschaleYear] = useState<string | null>(null);
  const [consultationsSearchInput, setConsultationsSearchInput] = useState("");
  const [consultationsFilteredSuggestions, setConsultationsFilteredSuggestions] = useState<Patient[]>([]);
  const [selectedConsultationPatient, setSelectedConsultationPatient] = useState<Patient | null>(null);
  const [consultationPatientData, setConsultationPatientData] = useState<SgbvRow[]>([]);
  const [consultationPatientLoading, setConsultationPatientLoading] = useState(false);
  const [ausbildungspauschaleSubTab, setAusbildungspauschaleSubTab] = useState(0);
  const [ausbildungspauschaleSearchInput, setAusbildungspauschaleSearchInput] = useState("");
  const [ausbildungspauschaleFilteredSuggestions, setAusbildungspauschaleFilteredSuggestions] = useState<Patient[]>([]);
  const [selectedAusbildungspauschalePatient, setSelectedAusbildungspauschalePatient] = useState<Patient | null>(null);
  const [ausbildungspauschalePatientData, setAusbildungspauschalePatientData] = useState<SgbvRow[]>([]);
  const [ausbildungspauschalePatientLoading, setAusbildungspauschalePatientLoading] = useState(false);

  useEffect(() => {
    loadPatients();
    loadTabData();
  }, []);

  const loadPatients = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiFetch(API_BASE_URL + "/analytics/patients");
      if (!response.ok) throw new Error("Patienten konnten nicht geladen werden");
      const data = await response.json();
      setPatients(data.patients || []);
    } catch (err: any) {
      setError(err.message || "Patienten konnten nicht geladen werden");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadTabData = async () => {
    setTabLoading(true);
    try {
      const [billingSummaryRes, sgbvRes, verhinderungRes, sgbxiRes, consultationsRes, ausbildungspauschaleRes] = await Promise.all([
        apiFetch(API_BASE_URL + "/analytics/billing-summary"),
        apiFetch(API_BASE_URL + "/analytics/sgbv"),
        apiFetch(API_BASE_URL + "/analytics/verhinderungspflege"),
        apiFetch(API_BASE_URL + "/analytics/sgbxi"),
        apiFetch(API_BASE_URL + "/analytics/consultations"),
        apiFetch(API_BASE_URL + "/analytics/ausbildungspauschale"),
      ]);

      if (billingSummaryRes.ok) {
        const data = await billingSummaryRes.json();
        console.log("Billing Summary Data:", data);
        // Ensure amounts are numbers
        const processedData = (data.data || []).map((item: any) => ({
          ...item,
          count: Number(item.count) || 0,
          amount: Number(item.amount) || 0,
        }));
        setBillingSummary(processedData);
      } else {
        console.error("Billing Summary Error:", billingSummaryRes.status);
      }

      if (sgbvRes.ok) {
        const data = await sgbvRes.json();
        console.log("SGBV Data:", data);
        // Ensure amounts are numbers
        const processedData = (data.data || []).map((item: any) => ({
          ...item,
          invoice_count: Number(item.invoice_count) || 0,
          total_amount: Number(item.total_amount) || 0,
        }));
        setSgbvData(processedData);
      } else {
        console.error("SGBV Error:", sgbvRes.status);
      }

      if (verhinderungRes.ok) {
        const data = await verhinderungRes.json();
        console.log("VerhinderungsPflege Data:", data);
        // Ensure amounts are numbers
        const processedData = (data.data || []).map((item: any) => ({
          ...item,
          invoice_count: Number(item.invoice_count) || 0,
          total_amount: Number(item.total_amount) || 0,
        }));
        setVerhinderungspflegeData(processedData);
      } else {
        console.error("VerhinderungsPflege Error:", verhinderungRes.status);
      }

      if (sgbxiRes.ok) {
        const data = await sgbxiRes.json();
        console.log("SGBXI Data:", data);
        // Ensure amounts are numbers
        const processedData = (data.data || []).map((item: any) => ({
          ...item,
          invoice_count: Number(item.invoice_count) || 0,
          total_amount: Number(item.total_amount) || 0,
        }));
        setSgbxiData(processedData);
      } else {
        console.error("SGBXI Error:", sgbxiRes.status);
      }

      if (consultationsRes.ok) {
        const data = await consultationsRes.json();
        console.log("Consultations Data:", data);
        // Ensure amounts are numbers
        const processedData = (data.data || []).map((item: any) => ({
          ...item,
          invoice_count: Number(item.invoice_count) || 0,
          total_amount: Number(item.total_amount) || 0,
        }));
        setConsultationsData(processedData);
      } else {
        console.error("Consultations Error:", consultationsRes.status);
      }

      if (ausbildungspauschaleRes.ok) {
        const data = await ausbildungspauschaleRes.json();
        console.log("Ausbildungspauschale Data:", data);
        const processedData = (data.data || []).map((item: any) => ({
          ...item,
          invoice_count: Number(item.invoice_count) || 0,
          total_amount: Number(item.total_amount) || 0,
        }));
        setAusbildungspauschaleData(processedData);
      } else {
        console.error("Ausbildungspauschale Error:", ausbildungspauschaleRes.status);
      }
    } catch (err: any) {
      console.error("Analysedaten konnten nicht geladen werden:", err);
    } finally {
      setTabLoading(false);
    }
  };

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setTabValue(newValue);
  };

  // Helper function to extract unique years from data
  const getYearsFromData = (data: SgbvRow[] | BillingSummary[]): string[] => {
    const years = new Set<string>();
    data.forEach((item: any) => {
      const month = item.month; // format: MM/YYYY
      if (month && month.includes("/")) {
        const year = month.split("/")[1];
        years.add(year);
      }
    });
    return Array.from(years).sort().reverse(); // Sort descending (latest year first)
  };

  // Helper function to filter data by year
  const filterDataByYear = (data: any[], year: string | null): any[] => {
    if (!year) return data;
    return data.filter((item: any) => {
      const month = item.month;
      if (month && month.includes("/")) {
        const dataYear = month.split("/")[1];
        return dataYear === year;
      }
      return false;
    });
  };

  const getYearlyTotalAmount = (data: SgbvRow[], year: string | null): number => {
    return (filterDataByYear(data, year) as SgbvRow[]).reduce(
      (sum, row) => sum + (Number(row.total_amount) || 0),
      0
    );
  };

  // Get available years for each dataset
  const billingSummaryYears = getYearsFromData(billingSummary);
  const sgbxiYears = getYearsFromData(sgbxiData);
  const sgbvYears = getYearsFromData(sgbvData);
  const verhinderungspflegeYears = getYearsFromData(verhinderungspflegeData);
  const consultationsYears = getYearsFromData(consultationsData);
  const ausbildungspauschaleYears = getYearsFromData(ausbildungspauschaleData);

  // Set default year on first load
  useEffect(() => {
    if (billingSummaryYears.length > 0 && !selectedBillingSummaryYear) {
      setSelectedBillingSummaryYear(billingSummaryYears[0]);
    }
    if (sgbxiYears.length > 0 && !selectedSgbxiYear) {
      setSelectedSgbxiYear(sgbxiYears[0]);
    }
    if (sgbvYears.length > 0 && !selectedSgbvYear) {
      setSelectedSgbvYear(sgbvYears[0]);
    }
    if (verhinderungspflegeYears.length > 0 && !selectedVerhinderungspflegeYear) {
      setSelectedVerhinderungspflegeYear(verhinderungspflegeYears[0]);
    }
    if (consultationsYears.length > 0 && !selectedConsultationYear) {
      setSelectedConsultationYear(consultationsYears[0]);
    }
    if (ausbildungspauschaleYears.length > 0 && !selectedAusbildungspauschaleYear) {
      setSelectedAusbildungspauschaleYear(ausbildungspauschaleYears[0]);
    }
  }, [billingSummary, sgbxiData, sgbvData, verhinderungspflegeData, consultationsData, ausbildungspauschaleData]);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchInput(value);
    
    if (value.trim() === "") {
      setFilteredSuggestions([]);
    } else {
      const suggestions = patients.filter(
        (p) =>
          p.name.toLowerCase().includes(value.toLowerCase()) &&
          !selectedPatients.some((sp) => sp.id === p.id)
      );
      setFilteredSuggestions(suggestions.slice(0, 10));
    }
  };

  const addPatient = async (patient: Patient) => {
    setSearchInput("");
    setFilteredSuggestions([]);
    
    if (selectedPatients.some((p) => p.id === patient.id)) {
      return;
    }

    setLoadingPatient(patient.id);
    try {
      const response = await apiFetch(
        `${API_BASE_URL}/analytics/patient/${patient.id}/histogram`
      );
      if (!response.ok) throw new Error("Failed to fetch histogram");
      const data = await response.json();
      
      console.log("Chart data from backend:", data);
      
      if (data.chart_data && data.chart_data.data && Array.isArray(data.chart_data.data)) {
        const newChartData = new Map(chartData);
        newChartData.set(patient.id, data.chart_data.data);
        setChartData(newChartData);
        setSelectedPatients([...selectedPatients, patient]);
      } else {
        throw new Error("Invalid data format from backend");
      }
    } catch (err: any) {
      setError(`Failed to load histogram for patient: ${err.message}`);
      console.error(err);
    } finally {
      setLoadingPatient(null);
    }
  };

  const removePatient = (patientId: string) => {
    setSelectedPatients(selectedPatients.filter((p) => p.id !== patientId));
    const newChartData = new Map(chartData);
    newChartData.delete(patientId);
    setChartData(newChartData);
  };

  const handleSgbvPatientSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSgbvSearchInput(value);
    
    if (value.trim() === "") {
      setSgbvFilteredSuggestions([]);
    } else {
      const suggestions = patients.filter((p) =>
        p.name.toLowerCase().includes(value.toLowerCase())
      );
      setSgbvFilteredSuggestions(suggestions.slice(0, 10));
    }
  };

  const selectSgbvPatient = async (patient: Patient) => {
    setSgbvSearchInput("");
    setSgbvFilteredSuggestions([]);
    setSelectedSgbvPatient(patient);
    setSgbvPatientLoading(true);
    
    try {
      const response = await apiFetch(`${API_BASE_URL}/analytics/sgbv/patient/${patient.id}`);
      if (!response.ok) throw new Error("Failed to fetch SGB V data");
      const data = await response.json();
      setSgbvPatientData(data.data || []);
    } catch (err: any) {
      setError(`Failed to load SGB V data: ${err.message}`);
      console.error(err);
    } finally {
      setSgbvPatientLoading(false);
    }
  };

  const handleVerhinderungspflegeSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setVerhinderungspflegeSearchInput(value);
    
    if (value.trim() === "") {
      setVerhinderungspflegeFilteredSuggestions([]);
    } else {
      const suggestions = patients.filter((p) =>
        p.name.toLowerCase().includes(value.toLowerCase())
      );
      setVerhinderungspflegeFilteredSuggestions(suggestions.slice(0, 10));
    }
  };

  const selectVerhinderungspflegePatient = async (patient: Patient) => {
    setVerhinderungspflegeSearchInput("");
    setVerhinderungspflegeFilteredSuggestions([]);
    setSelectedVerhinderungspflegePatient(patient);
    setVerhinderungspflegePatientLoading(true);
    
    try {
      const response = await apiFetch(`${API_BASE_URL}/analytics/verhinderungspflege/patient/${patient.id}`);
      if (!response.ok) throw new Error("Failed to fetch Verhinderungspflege data");
      const data = await response.json();
      setVerhinderungspflegePatientData(data.data || []);
    } catch (err: any) {
      setError(`Failed to load Verhinderungspflege data: ${err.message}`);
      console.error(err);
    } finally {
      setVerhinderungspflegePatientLoading(false);
    }
  };

  const handleConsultationSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setConsultationsSearchInput(value);
    
    if (value.trim() === "") {
      setConsultationsFilteredSuggestions([]);
    } else {
      const suggestions = patients.filter((p) =>
        p.name.toLowerCase().includes(value.toLowerCase())
      );
      setConsultationsFilteredSuggestions(suggestions.slice(0, 10));
    }
  };

  const selectConsultationPatient = async (patient: Patient) => {
    setConsultationsSearchInput("");
    setConsultationsFilteredSuggestions([]);
    setSelectedConsultationPatient(patient);
    setConsultationPatientLoading(true);
    
    try {
      const response = await apiFetch(`${API_BASE_URL}/analytics/consultations/patient/${patient.id}`);
      if (!response.ok) throw new Error("Failed to fetch Consultations data");
      const data = await response.json();
      setConsultationPatientData(data.data || []);
    } catch (err: any) {
      setError(`Failed to load Consultations data: ${err.message}`);
      console.error(err);
    } finally {
      setConsultationPatientLoading(false);
    }
  };

  const handleAusbildungspauschaleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setAusbildungspauschaleSearchInput(value);

    if (value.trim() === "") {
      setAusbildungspauschaleFilteredSuggestions([]);
    } else {
      const suggestions = patients.filter((p) =>
        p.name.toLowerCase().includes(value.toLowerCase())
      );
      setAusbildungspauschaleFilteredSuggestions(suggestions.slice(0, 10));
    }
  };

  const selectAusbildungspauschalePatient = async (patient: Patient) => {
    setAusbildungspauschaleSearchInput("");
    setAusbildungspauschaleFilteredSuggestions([]);
    setSelectedAusbildungspauschalePatient(patient);
    setAusbildungspauschalePatientLoading(true);

    try {
      const response = await apiFetch(`${API_BASE_URL}/analytics/ausbildungspauschale/patient/${patient.id}`);
      if (!response.ok) throw new Error("Failed to fetch Ausbildungspauschale data");
      const data = await response.json();
      setAusbildungspauschalePatientData(data.data || []);
    } catch (err: any) {
      setError(`Failed to load Ausbildungspauschale data: ${err.message}`);
      console.error(err);
    } finally {
      setAusbildungspauschalePatientLoading(false);
    }
  };

  return (
    <Box sx={{ width: "100%", height: "100vh", display: "flex", flexDirection: "column" }}>
      <Box sx={{ p: 2, display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #ddd" }}>
        <Typography variant="h5">Analyse-Dashboard</Typography>
      </Box>

      {error && (
        <Alert severity="error" sx={{ m: 2 }}>
          {error}
        </Alert>
      )}

      <Box sx={{ borderBottom: 1, borderColor: "divider" }}>
        <Tabs
          value={tabValue}
          onChange={handleTabChange}
          aria-label="analytics tabs"
          sx={{ px: 2 }}
        >
          <Tab label="Abrechnungszusammenfassung" id="tab-0" aria-controls="tabpanel-0" />
          <Tab label="SBG XI & Entlastungsleistungen" id="tab-1" aria-controls="tabpanel-1" />
          <Tab label="SGB V" id="tab-2" aria-controls="tabpanel-2" />
          <Tab label="Verhinderungspflege" id="tab-3" aria-controls="tabpanel-3" />
          <Tab label="Beratungsbesuche" id="tab-4" aria-controls="tabpanel-4" />
          <Tab label="Ausbildungspauschale" id="tab-5" aria-controls="tabpanel-5" />
        </Tabs>
      </Box>

      <Container maxWidth="lg" sx={{ display: "flex", flexDirection: "column", gap: 3, flex: 1, overflow: "auto", py: 2 }}>
        {/* Tab 0: Billing Summary */}
        <TabPanel value={tabValue} index={0}>
          {tabLoading ? (
            <CircularProgress />
          ) : billingSummary.length > 0 ? (
            <Stack spacing={4} sx={{ pt: 2, pb: 2 }}>
              {/* Year Selector */}
              {billingSummaryYears.length > 0 && (
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Jahr:</Typography>
                  {billingSummaryYears.map((year) => (
                    <Chip
                      key={year}
                      label={year}
                      onClick={() => setSelectedBillingSummaryYear(year)}
                      color={selectedBillingSummaryYear === year ? "primary" : "default"}
                      variant={selectedBillingSummaryYear === year ? "filled" : "outlined"}
                    />
                  ))}
                </Box>
              )}

              {/* Chart 1: Invoice Count - Now showing stacked breakdown */}
              <Box>
                <Typography variant="h6" sx={{ mb: 3, fontWeight: 600 }}>Gesamtbetrag (€) - Aufgeschlüsselt nach Leistungsart</Typography>
                <ResponsiveContainer width="100%" height={550}>
                  <BarChart data={filterDataByYear(billingSummary, selectedBillingSummaryYear)} margin={{ top: 50, right: 40, left: 60, bottom: 80 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                    <XAxis dataKey="month" angle={-45} textAnchor="end" height={100} />
                    <YAxis label={{ value: 'Betrag (€)', angle: -90, position: 'insideLeft', offset: -10 }} />
                    <Tooltip 
                      formatter={(value: any) => `€${Number(value).toFixed(2)}`}
                      cursor={{ fill: 'rgba(0, 0, 0, 0.05)' }}
                      contentStyle={{ backgroundColor: '#fff', border: '1px solid #ccc', borderRadius: '8px', padding: '8px' }}
                      wrapperStyle={{ outline: 'none' }}
                    />
                    <Legend 
                      wrapperStyle={{ paddingTop: '20px' }}
                      verticalAlign="top"
                      height={36}
                    />
                    <Bar dataKey="SGBXI" stackId="a" fill="#1976d2" name="SGB XI" />
                    <Bar dataKey="SGB V" stackId="a" fill="#388e3c" name="SGB V" />
                    <Bar dataKey="Verhinderungspflege" stackId="a" fill="#7b1fa2" name="Verhinderungspflege" />
                    <Bar dataKey="Beratungsbesuche" stackId="a" fill="#c62828" name="Beratungsbesuche" />
                    <Bar dataKey="Entleistung" stackId="a" fill="#f57c00" name="Entleistung" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            </Stack>
          ) : (
            <Alert severity="info">Keine Abrechnungsdaten verfügbar</Alert>
          )}
        </TabPanel>

        {/* Tab 1: SGB XI & Entlastungsleistungen */}
        <TabPanel value={tabValue} index={1}>
          {/* Layout with vertical sidebar tabs on left and content on right */}
          <Box sx={{ display: 'flex', minHeight: 500, ml: -2 }}>
            {/* Sidebar with vertical tabs */}
            <Box sx={{ 
              borderRight: 1, 
              borderColor: 'divider', 
              pr: 1,
              minWidth: 120,
            }}>
              <Tabs 
                orientation="vertical"
                value={sgbxiSubTab} 
                onChange={(_, newValue) => setSgbxiSubTab(newValue)}
                sx={{ 
                  '& .MuiTab-root': { 
                    alignItems: 'flex-start',
                    textAlign: 'left',
                    minHeight: 40,
                    px: 1,
                    fontSize: '0.85rem',
                  }
                }}
              >
                <Tab label="Übersicht" />
                <Tab label="Patientensuche" />
              </Tabs>
            </Box>

            {/* Content area */}
            <Box sx={{ flex: 1, pl: 2 }}>
              {/* Sub-tab 0: Übersicht (Aggregated charts) */}
              {sgbxiSubTab === 0 && (
                <>
                  {tabLoading ? (
                    <CircularProgress />
                  ) : sgbxiData && sgbxiData.length > 0 ? (
                    <Stack spacing={4} sx={{ pt: 0, pb: 2 }}>
                      {/* Year Selector */}
                      {sgbxiYears.length > 0 && (
                        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Jahr:</Typography>
                          {sgbxiYears.map((year) => (
                            <Chip
                              key={year}
                              label={year}
                              onClick={() => setSelectedSgbxiYear(year)}
                              color={selectedSgbxiYear === year ? "primary" : "default"}
                              variant={selectedSgbxiYear === year ? "filled" : "outlined"}
                            />
                          ))}
                        </Box>
                      )}

                      <Grid container spacing={3}>
                        <Grid item xs={12} md={6}>
                          <Box>
                            <Typography variant="h6" sx={{ mb: 3, fontWeight: 600 }}>Anzahl Belege</Typography>
                            <ResponsiveContainer width="100%" height={350}>
                              <BarChart data={filterDataByYear(sgbxiData, selectedSgbxiYear)} margin={{ top: 20, right: 40, left: 60, bottom: 50 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                                <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} />
                                <YAxis label={{ value: 'Anzahl', angle: -90, position: 'insideLeft', offset: -10 }} />
                                <Tooltip cursor={{ fill: 'rgba(0, 0, 0, 0.05)' }} />
                                <Bar dataKey="invoice_count" fill="#1976d2" radius={[8, 8, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </Box>
                        </Grid>

                        <Grid item xs={12} md={6}>
                          <Box>
                            <Typography variant="h6" sx={{ mb: 3, fontWeight: 600 }}>Gesamtbetrag (€)</Typography>
                            <ResponsiveContainer width="100%" height={350}>
                              <BarChart data={filterDataByYear(sgbxiData, selectedSgbxiYear)} margin={{ top: 20, right: 40, left: 60, bottom: 50 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                                <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} />
                                <YAxis label={{ value: 'Betrag (€)', angle: -90, position: 'insideLeft', offset: -10 }} />
                                <Tooltip formatter={(value) => `€${Number(value).toFixed(2)}`} cursor={{ fill: 'rgba(0, 0, 0, 0.05)' }} />
                                <Bar dataKey="total_amount" fill="#d32f2f" radius={[8, 8, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </Box>
                        </Grid>
                      </Grid>
                    </Stack>
                  ) : (
                    <Alert severity="info">Keine SGB XI & Entlastungsdaten verfügbar</Alert>
                  )}
                </>
              )}

              {/* Sub-tab 1: Patientensuche */}
              {sgbxiSubTab === 1 && (
                <>
                  {/* Year Selector */}
                  {sgbxiYears.length > 0 && (
                    <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center", mb: 2 }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Jahr:</Typography>
                      {sgbxiYears.map((year) => (
                        <Chip
                          key={year}
                          label={year}
                          onClick={() => setSelectedSgbxiYear(year)}
                          color={selectedSgbxiYear === year ? "primary" : "default"}
                          variant={selectedSgbxiYear === year ? "filled" : "outlined"}
                        />
                      ))}
                    </Box>
                  )}

                  {/* Patient Search Section */}
                  <Box sx={{ position: "relative", mb: 3 }}>
                    <TextField
                      fullWidth
                      placeholder="Patientennamen durchsuchen..."
                      value={searchInput}
                      onChange={handleSearchChange}
                      disabled={loading}
                      sx={{ backgroundColor: "#f5f5f5" }}
                    />
                    
                    {filteredSuggestions.length > 0 && (
                      <Box
                        sx={{
                          position: "absolute",
                          top: "100%",
                          left: 0,
                          right: 0,
                          backgroundColor: "white",
                          border: "1px solid #ddd",
                          borderTop: "none",
                          maxHeight: "300px",
                          overflowY: "auto",
                          zIndex: 10,
                        }}
                      >
                        {filteredSuggestions.map((patient) => (
                          <Box
                            key={patient.id}
                            onClick={() => addPatient(patient)}
                            sx={{
                              p: 1.5,
                              cursor: "pointer",
                              "&:hover": { backgroundColor: "#f0f0f0" },
                              borderBottom: "1px solid #eee",
                            }}
                          >
                            {patient.name}
                          </Box>
                        ))}
                      </Box>
                    )}
                  </Box>

                  {/* Selected patients chips */}
                  {selectedPatients.length > 0 && (
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 3 }}>
                      {selectedPatients.map((patient) => (
                        <Chip
                          key={patient.id}
                          label={patient.name}
                          onDelete={() => removePatient(patient.id)}
                          color="primary"
                        />
                      ))}
                    </Box>
                  )}

                  {/* Charts */}
                  <Box sx={{ flex: 1, overflowY: "auto" }}>
                    {selectedPatients.length === 0 ? (
                      <Alert severity="info">Wählen Sie einen Patienten aus, um Rechnungsstatistiken anzuzeigen</Alert>
                    ) : (
                      <Stack spacing={3}>
                        {selectedPatients.map((patient) => {
                          const data = chartData.get(patient.id);
                          
                          return (
                            <Card key={`card-${patient.id}`} sx={{ p: 2 }}>
                              <Typography variant="h6" sx={{ mb: 2 }}>
                                {patient.name}
                              </Typography>
                              {data && data.length > 0 ? (
                                <ResponsiveContainer width="100%" height={400}>
                                  <BarChart data={filterDataByYear(data, selectedSgbxiYear)} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}>
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis dataKey="month" />
                                    <YAxis domain={[0, 3000]} label={{ value: 'Betrag (€)', angle: -90, position: 'insideLeft' }} />
                                    <Tooltip formatter={(value) => [`€${Number(value).toFixed(2)}`, '']} />
                                    <Legend />
                                    <Bar dataKey="SGBXI" fill="#1976d2" barSize={40} />
                                    <Bar dataKey="Entleistung" fill="#d32f2f" barSize={40} />
                                  </BarChart>
                                </ResponsiveContainer>
                              ) : (
                                <CircularProgress />
                              )}
                            </Card>
                          );
                        })}
                      </Stack>
                    )}
                  </Box>
                </>
              )}
            </Box>
          </Box>
        </TabPanel>

        {/* Tab 2: SGB V */}
        <TabPanel value={tabValue} index={2}>
          {/* Layout with vertical sidebar tabs on left and content on right */}
          <Box sx={{ display: 'flex', minHeight: 500, ml: -2 }}>
            {/* Sidebar with vertical tabs */}
            <Box sx={{ 
              borderRight: 1, 
              borderColor: 'divider', 
              pr: 1,
              minWidth: 120,
            }}>
              <Tabs 
                orientation="vertical"
                value={sgbvSubTab} 
                onChange={(_, newValue) => setSgbvSubTab(newValue)}
                sx={{ 
                  '& .MuiTab-root': { 
                    alignItems: 'flex-start',
                    textAlign: 'left',
                    minHeight: 40,
                    px: 1,
                    fontSize: '0.85rem',
                  }
                }}
              >
                <Tab label="Übersicht" />
                <Tab label="Patientensuche" />
              </Tabs>
            </Box>

            {/* Content area */}
            <Box sx={{ flex: 1, pl: 2 }}>
              {/* Sub-tab 0: Übersicht */}
              {sgbvSubTab === 0 && (
                <>
                  {tabLoading ? (
                    <CircularProgress />
                  ) : sgbvData && sgbvData.length > 0 ? (
                    <Stack spacing={4} sx={{ pt: 0, pb: 2 }}>
                      {/* Year Selector */}
                      {sgbvYears.length > 0 && (
                        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Jahr:</Typography>
                          {sgbvYears.map((year) => (
                            <Chip
                              key={year}
                              label={year}
                              onClick={() => setSelectedSgbvYear(year)}
                              color={selectedSgbvYear === year ? "primary" : "default"}
                              variant={selectedSgbvYear === year ? "filled" : "outlined"}
                            />
                          ))}
                        </Box>
                      )}

                      <Grid container spacing={3}>
                        <Grid item xs={12} md={6}>
                          <Box>
                            <Typography variant="h6" sx={{ mb: 3, fontWeight: 600 }}>Anzahl Belege</Typography>
                            <ResponsiveContainer width="100%" height={350}>
                              <BarChart data={filterDataByYear(sgbvData, selectedSgbvYear) as SgbvRow[]} margin={{ top: 20, right: 40, left: 60, bottom: 50 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                                <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} />
                                <YAxis label={{ value: 'Anzahl', angle: -90, position: 'insideLeft', offset: -10 }} />
                                <Tooltip cursor={{ fill: 'rgba(0, 0, 0, 0.05)' }} />
                                <Bar dataKey="invoice_count" fill="#1976d2" radius={[8, 8, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </Box>
                        </Grid>

                        <Grid item xs={12} md={6}>
                          <Box>
                            <Typography variant="h6" sx={{ mb: 3, fontWeight: 600 }}>Gesamtbetrag (€)</Typography>
                            <ResponsiveContainer width="100%" height={350}>
                              <BarChart data={filterDataByYear(sgbvData, selectedSgbvYear) as SgbvRow[]} margin={{ top: 20, right: 40, left: 60, bottom: 50 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                                <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} />
                                <YAxis label={{ value: 'Betrag (€)', angle: -90, position: 'insideLeft', offset: -10 }} />
                                <Tooltip formatter={(value) => `€${Number(value).toFixed(2)}`} cursor={{ fill: 'rgba(0, 0, 0, 0.05)' }} />
                                <Bar dataKey="total_amount" fill="#d32f2f" radius={[8, 8, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </Box>
                        </Grid>
                      </Grid>
                    </Stack>
                  ) : (
                    <Alert severity="info">Keine SGB V-Daten verfügbar</Alert>
                  )}
                </>
              )}

              {/* Sub-tab 1: Patientensuche */}
              {sgbvSubTab === 1 && (
                <>
                  {/* Year Selector */}
                  {sgbvYears.length > 0 && (
                    <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center", mb: 2 }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Jahr:</Typography>
                      {sgbvYears.map((year) => (
                        <Chip
                          key={year}
                          label={year}
                          onClick={() => setSelectedSgbvYear(year)}
                          color={selectedSgbvYear === year ? "primary" : "default"}
                          variant={selectedSgbvYear === year ? "filled" : "outlined"}
                        />
                      ))}
                    </Box>
                  )}

                  {/* Patient Search Section */}
                  <Box sx={{ position: "relative", mb: 3 }}>
                    <TextField
                      fullWidth
                      placeholder="Patientennamen durchsuchen..."
                      value={sgbvSearchInput}
                      onChange={handleSgbvPatientSearchChange}
                      disabled={loading}
                      sx={{ backgroundColor: "#f5f5f5" }}
                    />
                    
                    {sgbvFilteredSuggestions.length > 0 && (
                      <Box
                        sx={{
                          position: "absolute",
                          top: "100%",
                          left: 0,
                          right: 0,
                          backgroundColor: "white",
                          border: "1px solid #ddd",
                          borderTop: "none",
                          maxHeight: "300px",
                          overflowY: "auto",
                          zIndex: 10,
                        }}
                      >
                        {sgbvFilteredSuggestions.map((patient) => (
                          <Box
                            key={patient.id}
                            onClick={() => selectSgbvPatient(patient)}
                            sx={{
                              p: 1.5,
                              cursor: "pointer",
                              "&:hover": { backgroundColor: "#f0f0f0" },
                              borderBottom: "1px solid #eee",
                            }}
                          >
                            {patient.name}
                          </Box>
                        ))}
                      </Box>
                    )}
                  </Box>

                  {/* Selected patient chip */}
                  {selectedSgbvPatient && (
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 3 }}>
                      <Chip
                        label={selectedSgbvPatient.name}
                        onDelete={() => setSelectedSgbvPatient(null)}
                        color="primary"
                      />
                    </Box>
                  )}

                  {/* Chart */}
                  <Box sx={{ flex: 1, overflowY: "auto" }}>
                    {!selectedSgbvPatient ? (
                      <Alert severity="info">Wählen Sie einen Patienten aus, um Rechnungsstatistiken anzuzeigen</Alert>
                    ) : sgbvPatientLoading ? (
                      <CircularProgress />
                    ) : sgbvPatientData.length > 0 ? (
                      <Card sx={{ p: 2 }}>
                        <Typography variant="h6" sx={{ mb: 2 }}>
                          {selectedSgbvPatient.name}
                        </Typography>
                        <ResponsiveContainer width="100%" height={400}>
                          <BarChart data={filterDataByYear(sgbvPatientData, selectedSgbvYear)} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis dataKey="month" />
                            <YAxis label={{ value: 'Betrag (€)', angle: -90, position: 'insideLeft' }} />
                            <Tooltip formatter={(value) => [`€${Number(value).toFixed(2)}`, '']} />
                            <Bar dataKey="total_amount" fill="#d32f2f" radius={[8, 8, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </Card>
                    ) : (
                      <Alert severity="info">Keine SGB V-Daten für diesen Patienten</Alert>
                    )}
                  </Box>
                </>
              )}
            </Box>
          </Box>
        </TabPanel>

        {/* Tab 3: VerhinderungsPflege */}
        <TabPanel value={tabValue} index={3}>
          {/* Layout with vertical sidebar tabs on left and content on right */}
          <Box sx={{ display: 'flex', minHeight: 500, ml: -2 }}>
            {/* Sidebar with vertical tabs */}
            <Box sx={{ 
              borderRight: 1, 
              borderColor: 'divider', 
              pr: 1,
              minWidth: 120,
            }}>
              <Tabs 
                orientation="vertical"
                value={verhinderungspflegeSubTab} 
                onChange={(_, newValue) => setVerhinderungspflegeSubTab(newValue)}
                sx={{ 
                  '& .MuiTab-root': { 
                    alignItems: 'flex-start',
                    textAlign: 'left',
                    minHeight: 40,
                    px: 1,
                    fontSize: '0.85rem',
                  }
                }}
              >
                <Tab label="Übersicht" />
                <Tab label="Patientensuche" />
              </Tabs>
            </Box>

            {/* Content area */}
            <Box sx={{ flex: 1, pl: 2 }}>
              {/* Sub-tab 0: Übersicht */}
              {verhinderungspflegeSubTab === 0 && (
                <>
                  {tabLoading ? (
                    <CircularProgress />
                  ) : verhinderungspflegeData && verhinderungspflegeData.length > 0 ? (
                    <Stack spacing={4} sx={{ pt: 0, pb: 2 }}>
                      {/* Year Selector */}
                      {verhinderungspflegeYears.length > 0 && (
                        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Jahr:</Typography>
                          {verhinderungspflegeYears.map((year) => (
                            <Chip
                              key={year}
                              label={year}
                              onClick={() => setSelectedVerhinderungspflegeYear(year)}
                              color={selectedVerhinderungspflegeYear === year ? "primary" : "default"}
                              variant={selectedVerhinderungspflegeYear === year ? "filled" : "outlined"}
                            />
                          ))}
                        </Box>
                      )}

                      <Grid container spacing={3}>
                        <Grid item xs={12} md={6}>
                          <Box>
                            <Typography variant="h6" sx={{ mb: 3, fontWeight: 600 }}>Anzahl Belege</Typography>
                            <ResponsiveContainer width="100%" height={350}>
                              <BarChart data={filterDataByYear(verhinderungspflegeData, selectedVerhinderungspflegeYear) as SgbvRow[]} margin={{ top: 20, right: 40, left: 60, bottom: 50 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                                <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} />
                                <YAxis label={{ value: 'Anzahl', angle: -90, position: 'insideLeft', offset: -10 }} />
                                <Tooltip cursor={{ fill: 'rgba(0, 0, 0, 0.05)' }} />
                                <Bar dataKey="invoice_count" fill="#1976d2" radius={[8, 8, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </Box>
                        </Grid>

                        <Grid item xs={12} md={6}>
                          <Box>
                            <Typography variant="h6" sx={{ mb: 3, fontWeight: 600 }}>Gesamtbetrag (€)</Typography>
                            <ResponsiveContainer width="100%" height={350}>
                              <BarChart data={filterDataByYear(verhinderungspflegeData, selectedVerhinderungspflegeYear) as SgbvRow[]} margin={{ top: 20, right: 40, left: 60, bottom: 50 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                                <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} />
                                <YAxis label={{ value: 'Betrag (€)', angle: -90, position: 'insideLeft', offset: -10 }} />
                                <Tooltip formatter={(value) => `€${Number(value).toFixed(2)}`} cursor={{ fill: 'rgba(0, 0, 0, 0.05)' }} />
                                <Bar dataKey="total_amount" fill="#d32f2f" radius={[8, 8, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </Box>
                        </Grid>
                      </Grid>
                    </Stack>
                  ) : (
                    <Alert severity="info">Keine Verhinderungspflege-Daten verfügbar</Alert>
                  )}
                </>
              )}

              {/* Sub-tab 1: Patientensuche */}
              {verhinderungspflegeSubTab === 1 && (
                <>
                  {/* Year Selector */}
                  {verhinderungspflegeYears.length > 0 && (
                    <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center", mb: 2 }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Jahr:</Typography>
                      {verhinderungspflegeYears.map((year) => (
                        <Chip
                          key={year}
                          label={year}
                          onClick={() => setSelectedVerhinderungspflegeYear(year)}
                          color={selectedVerhinderungspflegeYear === year ? "primary" : "default"}
                          variant={selectedVerhinderungspflegeYear === year ? "filled" : "outlined"}
                        />
                      ))}
                    </Box>
                  )}

                  {/* Patient Search Section */}
                  <Box sx={{ position: "relative", mb: 3 }}>
                    <TextField
                      fullWidth
                      placeholder="Patientennamen durchsuchen..."
                      value={verhinderungspflegeSearchInput}
                      onChange={handleVerhinderungspflegeSearchChange}
                      disabled={loading}
                      sx={{ backgroundColor: "#f5f5f5" }}
                    />
                    
                    {verhinderungspflegeFilteredSuggestions.length > 0 && (
                      <Box
                        sx={{
                          position: "absolute",
                          top: "100%",
                          left: 0,
                          right: 0,
                          backgroundColor: "white",
                          border: "1px solid #ddd",
                          borderTop: "none",
                          maxHeight: "300px",
                          overflowY: "auto",
                          zIndex: 10,
                        }}
                      >
                        {verhinderungspflegeFilteredSuggestions.map((patient) => (
                          <Box
                            key={patient.id}
                            onClick={() => selectVerhinderungspflegePatient(patient)}
                            sx={{
                              p: 1.5,
                              cursor: "pointer",
                              "&:hover": { backgroundColor: "#f0f0f0" },
                              borderBottom: "1px solid #eee",
                            }}
                          >
                            {patient.name}
                          </Box>
                        ))}
                      </Box>
                    )}
                  </Box>

                  {/* Selected patient chip */}
                  {selectedVerhinderungspflegePatient && (
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 3 }}>
                      <Chip
                        label={selectedVerhinderungspflegePatient.name}
                        onDelete={() => setSelectedVerhinderungspflegePatient(null)}
                        color="primary"
                      />
                    </Box>
                  )}

                  {/* Chart */}
                  <Box sx={{ flex: 1, overflowY: "auto" }}>
                    {!selectedVerhinderungspflegePatient ? (
                      <Alert severity="info">Wählen Sie einen Patienten aus, um Rechnungsstatistiken anzuzeigen</Alert>
                    ) : verhinderungspflegePatientLoading ? (
                      <CircularProgress />
                    ) : verhinderungspflegePatientData.length > 0 ? (
                      <Card sx={{ p: 2 }}>
                        <Typography variant="h6" sx={{ mb: 2 }}>
                          {selectedVerhinderungspflegePatient.name}
                        </Typography>
                        <ResponsiveContainer width="100%" height={400}>
                          <BarChart data={filterDataByYear(verhinderungspflegePatientData, selectedVerhinderungspflegeYear)} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis dataKey="month" />
                            <YAxis label={{ value: 'Betrag (€)', angle: -90, position: 'insideLeft' }} />
                            <Tooltip formatter={(value) => [`€${Number(value).toFixed(2)}`, '']} />
                            <Bar dataKey="total_amount" fill="#d32f2f" radius={[8, 8, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </Card>
                    ) : (
                      <Alert severity="info">Keine Verhinderungspflege-Daten für diesen Patienten</Alert>
                    )}
                  </Box>
                </>
              )}
            </Box>
          </Box>
        </TabPanel>

        {/* Tab 4: Beratungsbesuche */}
        <TabPanel value={tabValue} index={4}>
          {/* Layout with vertical sidebar tabs on left and content on right */}
          <Box sx={{ display: 'flex', minHeight: 500, ml: -2 }}>
            {/* Sidebar with vertical tabs */}
            <Box sx={{ 
              borderRight: 1, 
              borderColor: 'divider', 
              pr: 1,
              minWidth: 120,
            }}>
              <Tabs 
                orientation="vertical"
                value={consultationsSubTab} 
                onChange={(_, newValue) => setConsultationsSubTab(newValue)}
                sx={{ 
                  '& .MuiTab-root': { 
                    alignItems: 'flex-start',
                    textAlign: 'left',
                    minHeight: 40,
                    px: 1,
                    fontSize: '0.85rem',
                  }
                }}
              >
                <Tab label="Übersicht" />
                <Tab label="Patientensuche" />
              </Tabs>
            </Box>

            {/* Content area */}
            <Box sx={{ flex: 1, pl: 2 }}>
              {/* Sub-tab 0: Übersicht */}
              {consultationsSubTab === 0 && (
                <>
                  {tabLoading ? (
                    <CircularProgress />
                  ) : consultationsData && consultationsData.length > 0 ? (
                    <Stack spacing={4} sx={{ pt: 0, pb: 2 }}>
                      {/* Year Selector */}
                      {consultationsYears.length > 0 && (
                        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Jahr:</Typography>
                          {consultationsYears.map((year) => (
                            <Chip
                              key={year}
                              label={year}
                              onClick={() => setSelectedConsultationYear(year)}
                              color={selectedConsultationYear === year ? "primary" : "default"}
                              variant={selectedConsultationYear === year ? "filled" : "outlined"}
                            />
                          ))}
                        </Box>
                      )}

                      <Grid container spacing={3}>
                        <Grid item xs={12} md={6}>
                          <Box>
                            <Typography variant="h6" sx={{ mb: 3, fontWeight: 600 }}>Anzahl Belege</Typography>
                            <ResponsiveContainer width="100%" height={350}>
                              <BarChart data={filterDataByYear(consultationsData, selectedConsultationYear) as SgbvRow[]} margin={{ top: 20, right: 40, left: 60, bottom: 50 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                                <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} />
                                <YAxis label={{ value: 'Anzahl', angle: -90, position: 'insideLeft', offset: -10 }} />
                                <Tooltip cursor={{ fill: 'rgba(0, 0, 0, 0.05)' }} />
                                <Bar dataKey="invoice_count" fill="#1976d2" radius={[8, 8, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </Box>
                        </Grid>

                        <Grid item xs={12} md={6}>
                          <Box>
                            <Typography variant="h6" sx={{ mb: 3, fontWeight: 600 }}>Gesamtbetrag (€)</Typography>
                            <ResponsiveContainer width="100%" height={350}>
                              <BarChart data={filterDataByYear(consultationsData, selectedConsultationYear) as SgbvRow[]} margin={{ top: 20, right: 40, left: 60, bottom: 50 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                                <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} />
                                <YAxis label={{ value: 'Betrag (€)', angle: -90, position: 'insideLeft', offset: -10 }} />
                                <Tooltip formatter={(value) => `€${Number(value).toFixed(2)}`} cursor={{ fill: 'rgba(0, 0, 0, 0.05)' }} />
                                <Bar dataKey="total_amount" fill="#d32f2f" radius={[8, 8, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </Box>
                        </Grid>
                      </Grid>
                    </Stack>
                  ) : (
                    <Alert severity="info">Keine Beratungsbesuche-Daten verfügbar</Alert>
                  )}
                </>
              )}

              {/* Sub-tab 1: Patientensuche */}
              {consultationsSubTab === 1 && (
                <>
                  {/* Year Selector */}
                  {consultationsYears.length > 0 && (
                    <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center", mb: 2 }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Jahr:</Typography>
                      {consultationsYears.map((year) => (
                        <Chip
                          key={year}
                          label={year}
                          onClick={() => setSelectedConsultationYear(year)}
                          color={selectedConsultationYear === year ? "primary" : "default"}
                          variant={selectedConsultationYear === year ? "filled" : "outlined"}
                        />
                      ))}
                    </Box>
                  )}

                  {/* Patient Search Section */}
                  <Box sx={{ position: "relative", mb: 3 }}>
                    <TextField
                      fullWidth
                      placeholder="Patientennamen durchsuchen..."
                      value={consultationsSearchInput}
                      onChange={handleConsultationSearchChange}
                      disabled={loading}
                      sx={{ backgroundColor: "#f5f5f5" }}
                    />
                    
                    {consultationsFilteredSuggestions.length > 0 && (
                      <Box
                        sx={{
                          position: "absolute",
                          top: "100%",
                          left: 0,
                          right: 0,
                          backgroundColor: "white",
                          border: "1px solid #ddd",
                          borderTop: "none",
                          maxHeight: "300px",
                          overflowY: "auto",
                          zIndex: 10,
                        }}
                      >
                        {consultationsFilteredSuggestions.map((patient) => (
                          <Box
                            key={patient.id}
                            onClick={() => selectConsultationPatient(patient)}
                            sx={{
                              p: 1.5,
                              cursor: "pointer",
                              "&:hover": { backgroundColor: "#f0f0f0" },
                              borderBottom: "1px solid #eee",
                            }}
                          >
                            {patient.name}
                          </Box>
                        ))}
                      </Box>
                    )}
                  </Box>

                  {/* Selected patient chip */}
                  {selectedConsultationPatient && (
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 3 }}>
                      <Chip
                        label={selectedConsultationPatient.name}
                        onDelete={() => setSelectedConsultationPatient(null)}
                        color="primary"
                      />
                    </Box>
                  )}

                  {/* Chart */}
                  <Box sx={{ flex: 1, overflowY: "auto" }}>
                    {!selectedConsultationPatient ? (
                      <Alert severity="info">Wählen Sie einen Patienten aus, um Rechnungsstatistiken anzuzeigen</Alert>
                    ) : consultationPatientLoading ? (
                      <CircularProgress />
                    ) : consultationPatientData.length > 0 ? (
                      <Card sx={{ p: 2 }}>
                        <Typography variant="h6" sx={{ mb: 2 }}>
                          {selectedConsultationPatient.name}
                        </Typography>
                        <ResponsiveContainer width="100%" height={400}>
                          <BarChart data={filterDataByYear(consultationPatientData, selectedConsultationYear)} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis dataKey="month" />
                            <YAxis label={{ value: 'Betrag (€)', angle: -90, position: 'insideLeft' }} />
                            <Tooltip formatter={(value) => [`€${Number(value).toFixed(2)}`, '']} />
                            <Bar dataKey="total_amount" fill="#d32f2f" radius={[8, 8, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </Card>
                    ) : (
                      <Alert severity="info">Keine Beratungsbesuche-Daten für diesen Patienten</Alert>
                    )}
                  </Box>
                </>
              )}
            </Box>
          </Box>
        </TabPanel>

        {/* Tab 5: Ausbildungspauschale */}
        <TabPanel value={tabValue} index={5}>
          <Box sx={{ display: 'flex', minHeight: 500, ml: -2 }}>
            <Box
              sx={{
                borderRight: 1,
                borderColor: 'divider',
                pr: 1,
                minWidth: 120,
              }}
            >
              <Tabs
                orientation="vertical"
                value={ausbildungspauschaleSubTab}
                onChange={(_, newValue) => setAusbildungspauschaleSubTab(newValue)}
                sx={{
                  '& .MuiTab-root': {
                    alignItems: 'flex-start',
                    textAlign: 'left',
                    minHeight: 40,
                    px: 1,
                    fontSize: '0.85rem',
                  }
                }}
              >
                <Tab label="Übersicht" />
                <Tab label="Patientensuche" />
              </Tabs>
            </Box>

            <Box sx={{ flex: 1, pl: 2 }}>
              {ausbildungspauschaleSubTab === 0 && (
                <>
                  {tabLoading ? (
                    <CircularProgress />
                  ) : ausbildungspauschaleData && ausbildungspauschaleData.length > 0 ? (
                    <Stack spacing={4} sx={{ pt: 0, pb: 2 }}>
                      {ausbildungspauschaleYears.length > 0 && (
                        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Jahr:</Typography>
                          {ausbildungspauschaleYears.map((year) => (
                            <Chip
                              key={year}
                              label={year}
                              onClick={() => setSelectedAusbildungspauschaleYear(year)}
                              color={selectedAusbildungspauschaleYear === year ? "primary" : "default"}
                              variant={selectedAusbildungspauschaleYear === year ? "filled" : "outlined"}
                            />
                          ))}
                        </Box>
                      )}

                      <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                        Gesamtsumme bis Monatsende ({selectedAusbildungspauschaleYear || "alle Jahre"}):
                        {" "}
                        €{getYearlyTotalAmount(ausbildungspauschaleData, selectedAusbildungspauschaleYear).toFixed(2)}
                      </Typography>

                      <Grid container spacing={3}>
                        <Grid item xs={12} md={6}>
                          <Box>
                            <Typography variant="h6" sx={{ mb: 3, fontWeight: 600 }}>Anzahl Positionen</Typography>
                            <ResponsiveContainer width="100%" height={350}>
                              <BarChart data={filterDataByYear(ausbildungspauschaleData, selectedAusbildungspauschaleYear) as SgbvRow[]} margin={{ top: 20, right: 40, left: 60, bottom: 50 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                                <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} />
                                <YAxis label={{ value: 'Anzahl', angle: -90, position: 'insideLeft', offset: -10 }} />
                                <Tooltip cursor={{ fill: 'rgba(0, 0, 0, 0.05)' }} />
                                <Bar dataKey="invoice_count" fill="#1976d2" radius={[8, 8, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </Box>
                        </Grid>

                        <Grid item xs={12} md={6}>
                          <Box>
                            <Typography variant="h6" sx={{ mb: 3, fontWeight: 600 }}>Gesamtbetrag (€)</Typography>
                            <ResponsiveContainer width="100%" height={350}>
                              <BarChart data={filterDataByYear(ausbildungspauschaleData, selectedAusbildungspauschaleYear) as SgbvRow[]} margin={{ top: 20, right: 40, left: 60, bottom: 50 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                                <XAxis dataKey="month" angle={-45} textAnchor="end" height={80} />
                                <YAxis label={{ value: 'Betrag (€)', angle: -90, position: 'insideLeft', offset: -10 }} />
                                <Tooltip formatter={(value) => `€${Number(value).toFixed(2)}`} cursor={{ fill: 'rgba(0, 0, 0, 0.05)' }} />
                                <Bar dataKey="total_amount" fill="#d32f2f" radius={[8, 8, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </Box>
                        </Grid>
                      </Grid>
                    </Stack>
                  ) : (
                    <Alert severity="info">Keine Ausbildungspauschale-Daten verfügbar</Alert>
                  )}
                </>
              )}

              {ausbildungspauschaleSubTab === 1 && (
                <>
                  {ausbildungspauschaleYears.length > 0 && (
                    <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center", mb: 2 }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Jahr:</Typography>
                      {ausbildungspauschaleYears.map((year) => (
                        <Chip
                          key={year}
                          label={year}
                          onClick={() => setSelectedAusbildungspauschaleYear(year)}
                          color={selectedAusbildungspauschaleYear === year ? "primary" : "default"}
                          variant={selectedAusbildungspauschaleYear === year ? "filled" : "outlined"}
                        />
                      ))}
                    </Box>
                  )}

                  <Box sx={{ position: "relative", mb: 3 }}>
                    <TextField
                      fullWidth
                      placeholder="Patientennamen durchsuchen..."
                      value={ausbildungspauschaleSearchInput}
                      onChange={handleAusbildungspauschaleSearchChange}
                      disabled={loading}
                      sx={{ backgroundColor: "#f5f5f5" }}
                    />

                    {ausbildungspauschaleFilteredSuggestions.length > 0 && (
                      <Box
                        sx={{
                          position: "absolute",
                          top: "100%",
                          left: 0,
                          right: 0,
                          backgroundColor: "white",
                          border: "1px solid #ddd",
                          borderTop: "none",
                          maxHeight: "300px",
                          overflowY: "auto",
                          zIndex: 10,
                        }}
                      >
                        {ausbildungspauschaleFilteredSuggestions.map((patient) => (
                          <Box
                            key={patient.id}
                            onClick={() => selectAusbildungspauschalePatient(patient)}
                            sx={{
                              p: 1.5,
                              cursor: "pointer",
                              "&:hover": { backgroundColor: "#f0f0f0" },
                              borderBottom: "1px solid #eee",
                            }}
                          >
                            {patient.name}
                          </Box>
                        ))}
                      </Box>
                    )}
                  </Box>

                  {selectedAusbildungspauschalePatient && (
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 3 }}>
                      <Chip
                        label={selectedAusbildungspauschalePatient.name}
                        onDelete={() => setSelectedAusbildungspauschalePatient(null)}
                        color="primary"
                      />
                    </Box>
                  )}

                  <Box sx={{ flex: 1, overflowY: "auto" }}>
                    {!selectedAusbildungspauschalePatient ? (
                      <Alert severity="info">Wählen Sie einen Patienten aus, um Ausbildungsdaten anzuzeigen</Alert>
                    ) : ausbildungspauschalePatientLoading ? (
                      <CircularProgress />
                    ) : ausbildungspauschalePatientData.length > 0 ? (
                      <Card sx={{ p: 2 }}>
                        <Typography variant="h6" sx={{ mb: 2 }}>
                          {selectedAusbildungspauschalePatient.name}
                        </Typography>
                        <Typography variant="subtitle1" sx={{ mb: 2, fontWeight: 700 }}>
                          Gesamtsumme bis Monatsende ({selectedAusbildungspauschaleYear || "alle Jahre"}):
                          {" "}
                          €{getYearlyTotalAmount(ausbildungspauschalePatientData, selectedAusbildungspauschaleYear).toFixed(2)}
                        </Typography>
                        <ResponsiveContainer width="100%" height={400}>
                          <BarChart data={filterDataByYear(ausbildungspauschalePatientData, selectedAusbildungspauschaleYear)} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis dataKey="month" />
                            <YAxis label={{ value: 'Betrag (€)', angle: -90, position: 'insideLeft' }} />
                            <Tooltip formatter={(value) => [`€${Number(value).toFixed(2)}`, '']} />
                            <Bar dataKey="total_amount" fill="#d32f2f" radius={[8, 8, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </Card>
                    ) : (
                      <Alert severity="info">Keine Ausbildungspauschale-Daten für diesen Patienten</Alert>
                    )}
                  </Box>
                </>
              )}
            </Box>
          </Box>
        </TabPanel>
      </Container>
    </Box>
  );
}
