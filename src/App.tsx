import { useState } from "react";
import {
  AppBar,
  Toolbar,
  Container,
  Box,
  Card,
  CardContent,
  CardActionArea,
  Grid,
  CssBaseline,
  ThemeProvider,
  createTheme,
  Typography,
} from "@mui/material";
import DescriptionIcon from "@mui/icons-material/Description";
import PeopleIcon from "@mui/icons-material/People";
import AnalyticsIcon from "@mui/icons-material/Analytics";
import RestoreIcon from "@mui/icons-material/Restore";
import PatientsScreen from "./screens/PatientsScreen";
import NewAbrechnungUploadScreen from "./screens/NewAbrechnungUploadScreen";
import NewAbrechnungProcessScreen from "./screens/NewAbrechnungProcessScreen";
import AbrechnungenScreen from "./screens/AbrechnungenScreen";
import AdminScreen from "./screens/AdminScreen";
import AiAnalyticsScreen from "./screens/AiAnalyticsScreen";
import AiResultScreen from "./screens/AiResultScreen";
import PreviousImportsScreen from "./screens/PreviousImportsScreen";
import PatientDetailScreenFixed from "./screens/PatientDetailScreenFixed";
import RechnungsverwaltungScreen from "./screens/RechnungsverwaltungScreen";
import LoginScreen from "./screens/LoginScreen";
import type { Screen } from "./types";
import ReceiptIcon from "@mui/icons-material/Receipt";
import { isLoggedIn, logout } from "./auth";
import LogoutIcon from "@mui/icons-material/Logout";
import IconButton from "@mui/material/IconButton";

const theme = createTheme({
  palette: {
    primary: {
      main: "#1976d2",
    },
    secondary: {
      main: "#dc004e",
    },
  },
  typography: {
    fontFamily: '"Roboto", "Helvetica", "Arial", sans-serif',
  },
});

function App() {
  const [authenticated, setAuthenticated] = useState(isLoggedIn());
  const [currentScreen, setCurrentScreen] = useState<Screen>("menu");
  const [abrechnungsmonat, setAbrechnungsmonat] = useState<string>("");
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [results, setResults] = useState<any[]>([]);

  if (!authenticated) {
    return (
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <LoginScreen onLoginSuccess={() => setAuthenticated(true)} />
      </ThemeProvider>
    );
  }

  const handleNavigation = (screen: Screen, result?: any) => {
    setCurrentScreen(screen);
    if (result) {
      setResults(result);
    }
  };

  const renderScreen = () => {
    switch (currentScreen) {
      case "menu":
        return (
          <Box sx={{ py: 4 }}>
            <Grid container spacing={3}>
              <Grid item xs={12} sm={6} md={4}>
                <Card
                  sx={{
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    cursor: "pointer",
                    transition: "all 0.3s ease",
                    "&:hover": {
                      transform: "translateY(-8px)",
                      boxShadow: 6,
                    },
                  }}
                >
                  <CardActionArea
                    onClick={() => handleNavigation("abrechnungen")}
                    sx={{ flexGrow: 1, display: "flex", flexDirection: "column" }}
                  >
                    <CardContent sx={{ textAlign: "center", flexGrow: 1 }}>
                      <DescriptionIcon
                        sx={{ fontSize: 60, color: "primary.main", mb: 2 }}
                      />
                      <Typography variant="h5" component="h2">
                        Privatrechnungen (KI)
                      </Typography>
                      <Typography
                        variant="body2"
                        color="textSecondary"
                        sx={{ mt: 1 }}
                      >
                        Automatische Generierung von Privatrechnungen
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>

              <Grid item xs={12} sm={6} md={4}>
                <Card
                  sx={{
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    cursor: "pointer",
                    transition: "all 0.3s ease",
                    "&:hover": {
                      transform: "translateY(-8px)",
                      boxShadow: 6,
                    },
                  }}
                >
                  <CardActionArea
                    onClick={() => handleNavigation("patients")}
                    sx={{ flexGrow: 1, display: "flex", flexDirection: "column" }}
                  >
                    <CardContent sx={{ textAlign: "center", flexGrow: 1 }}>
                      <PeopleIcon
                        sx={{ fontSize: 60, color: "primary.main", mb: 2 }}
                      />
                      <Typography variant="h5" component="h2">
                        Patienten
                      </Typography>
                      <Typography
                        variant="body2"
                        color="textSecondary"
                        sx={{ mt: 1 }}
                      >
                        Patientendaten hinzufügen und bearbeiten
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>

              <Grid item xs={12} sm={6} md={4}>
                <Card
                  sx={{
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    cursor: "pointer",
                    transition: "all 0.3s ease",
                    "&:hover": {
                      transform: "translateY(-8px)",
                      boxShadow: 6,
                    },
                  }}
                >
                  <CardActionArea
                    onClick={() => handleNavigation("ai_analytics")}
                    sx={{ flexGrow: 1, display: "flex", flexDirection: "column" }}
                  >
                    <CardContent sx={{ textAlign: "center", flexGrow: 1 }}>
                      <AnalyticsIcon
                        sx={{ fontSize: 60, color: "primary.main", mb: 2 }}
                      />
                      <Typography variant="h5" component="h2">
                        Analytics
                      </Typography>
                      <Typography
                        variant="body2"
                        color="textSecondary"
                        sx={{ mt: 1 }}
                      >
                        Daten-Analyse und Reports
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>

              <Grid item xs={12} sm={6} md={4}>
                <Card
                  sx={{
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    cursor: "pointer",
                    transition: "all 0.3s ease",
                    "&:hover": {
                      transform: "translateY(-8px)",
                      boxShadow: 6,
                    },
                  }}
                >
                  <CardActionArea
                    onClick={() => handleNavigation("previous_imports")}
                    sx={{ flexGrow: 1, display: "flex", flexDirection: "column" }}
                  >
                    <CardContent sx={{ textAlign: "center", flexGrow: 1 }}>
                      <RestoreIcon
                        sx={{ fontSize: 60, color: "primary.main", mb: 2 }}
                      />
                      <Typography variant="h5" component="h2">
                        Zuvor importierte Dateien
                      </Typography>
                      <Typography
                        variant="body2"
                        color="textSecondary"
                        sx={{ mt: 1 }}
                      >
                        Bereits importierte Abrechnungsdateien erneut importieren
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>

              <Grid item xs={12} sm={6} md={4}>
                <Card
                  sx={{
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    cursor: "pointer",
                    transition: "all 0.3s ease",
                    "&:hover": {
                      transform: "translateY(-8px)",
                      boxShadow: 6,
                    },
                  }}
                >
                  <CardActionArea
                    onClick={() => handleNavigation("rechnungsverwaltung")}
                    sx={{ flexGrow: 1, display: "flex", flexDirection: "column" }}
                  >
                    <CardContent sx={{ textAlign: "center", flexGrow: 1 }}>
                      <ReceiptIcon
                        sx={{ fontSize: 60, color: "primary.main", mb: 2 }}
                      />
                      <Typography variant="h5" component="h2">
                        Rechnungsverwaltung
                      </Typography>
                      <Typography
                        variant="body2"
                        color="textSecondary"
                        sx={{ mt: 1 }}
                      >
                        Rechnungsdetails bearbeiten und PDFs generieren
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>
            </Grid>
          </Box>
        );
      case "abrechnungen":
        return (
          <AbrechnungenScreen
            onGo={handleNavigation}
          />
        );
      case "new_abrechnung_upload":
        return (
          <NewAbrechnungUploadScreen
            activeFile={activeFile}
            abrechnungsmonat={abrechnungsmonat}
            setAbrechnungsmonat={setAbrechnungsmonat}
            setActiveFile={setActiveFile}
            onGo={handleNavigation}
          />
        );
      case "new_abrechnung_process":
        return (
          <NewAbrechnungProcessScreen
            activeFile={activeFile}
            abrechnungsmonat={abrechnungsmonat}
          />
        );
      case "previous_imports":
        return (
          <PreviousImportsScreen
            onGo={handleNavigation}
          />
        );
      case "admin":
        return (
          <AdminScreen />
        );
      case "patients":
        return (
          <PatientsScreen />
        );
      case "patient_detail":
        return (
          <PatientDetailScreenFixed
            patientId={null}
            onGo={handleNavigation}
          />
        );
      case "ai_analytics":
        return (
          <AiAnalyticsScreen />
        );
      case "ai_result":
        return (
          <AiResultScreen
            results={results}
            setResults={setResults}
          />
        );
      case "rechnungsverwaltung":
        return (
          <RechnungsverwaltungScreen />
        );
      default:
        return null;
    }
  };

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ display: "flex", flexDirection: "column", minHeight: "100vh", backgroundColor: "#f5f5f5" }}>
        <AppBar position="static">
          <Toolbar>
            <Box sx={{ flexGrow: 1 }}>
              <h1 style={{ margin: 0, fontSize: "24px" }}>
                Pflegedienst Jung
              </h1>
            </Box>
            {currentScreen !== "menu" && (
              <Typography
                variant="body1"
                sx={{ cursor: "pointer", mr: 2 }}
                onClick={() => handleNavigation("menu")}
              >
                ← Zurück
              </Typography>
            )}
            <IconButton color="inherit" onClick={logout} title="Abmelden">
              <LogoutIcon />
            </IconButton>
          </Toolbar>
        </AppBar>

        <Container maxWidth="lg" sx={{ mt: 4, mb: 4, flexGrow: 1 }}>
          {renderScreen()}
        </Container>
      </Box>
    </ThemeProvider>
  );
}

export default App;
