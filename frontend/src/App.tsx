import { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/layout/Layout';
import Login from './pages/Login';
import CustomerSelfRegister from './pages/CustomerSelfRegister';
import { useAuthStore } from './store/authStore';
import SeasonalSnow from './components/layout/SeasonalSnow';

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { token, isLoading } = useAuthStore();
  if (isLoading) {
    return <div className="h-screen w-screen flex items-center justify-center text-sm text-muted-foreground">Loading...</div>;
  }
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

function App() {
  const { checkAuth } = useAuthStore();
  
  useEffect(() => { 
    checkAuth(); 
  }, [checkAuth]);

  return (
    <>
      <SeasonalSnow />
      <Router>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register-customer" element={<CustomerSelfRegister />} />
        
        {/* Main Application uses MDI Workspace instead of routing */}
        <Route path="/" element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        } />
      </Routes>
    </Router>
    </>
  );
}

export default App;
