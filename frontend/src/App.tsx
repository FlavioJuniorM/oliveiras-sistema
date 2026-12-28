import { Sobre } from "./pages/publico/Sobre";
import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { RotaProtegida } from "./components/RotaProtegida";
import { AppLayout } from "./components/layout/AppLayout";
import { Login } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";
import { NovoPedido } from "./pages/pedidos/NovoPedido";
import { PedidosDoDia } from "./pages/pedidos/PedidosDoDia";
import { Clientes } from "./pages/clientes/Clientes";
import { Produtos } from "./pages/produtos/Produtos";
import { ContasReceber } from "./pages/financeiro/ContasReceber";
import { ContasPagar } from "./pages/financeiro/ContasPagar";
import { Relatorios } from "./pages/relatorios/Relatorios";
import { Usuarios } from "./pages/usuarios/Usuarios";
import { AcompanhamentoPedido, CatalogoPublico, CheckoutPublico } from "./pages/publico/PedidoPublico";
import { Configuracoes } from "./pages/configuracoes/Configuracoes";
import { MinhaSenha } from "./pages/MinhaSenha";
import { FechamentoCaixa } from "./pages/financeiro/FechamentoCaixa";
import { Fornecedores } from "./pages/financeiro/Fornecedores";
import { Funcionarios } from "./pages/financeiro/Funcionarios";
import { Taloes } from "./pages/taloes/Taloes";

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/pedir" element={<CatalogoPublico />} />
        <Route path="/sobre" element={<Sobre />} />
        <Route path="/pedir/checkout" element={<CheckoutPublico />} />
        <Route path="/acompanhar/:token" element={<AcompanhamentoPedido />} />

        <Route
          element={
            <RotaProtegida>
              <AppLayout />
            </RotaProtegida>
          }
        >
          <Route
            path="/"
            element={
              <RotaProtegida somenteAdmin>
                <Dashboard />
              </RotaProtegida>
            }
          />
          <Route path="/pedidos/novo" element={<NovoPedido />} />
          <Route path="/pedidos" element={<PedidosDoDia />} />
          <Route path="/clientes" element={<Clientes />} />
          <Route path="/minha-senha" element={<MinhaSenha />} />
          <Route
            path="/financeiro/caixa"
            element={
              <RotaProtegida somenteAdmin>
                <FechamentoCaixa />
              </RotaProtegida>
            }
          />
          <Route path="/produtos" element={<Produtos />} />
          <Route
            path="/financeiro/contas-a-receber"
            element={
              <RotaProtegida somenteAdmin>
                <ContasReceber />
              </RotaProtegida>
            }
          />
          <Route
            path="/financeiro/contas-a-pagar"
            element={
              <RotaProtegida somenteAdmin>
                <ContasPagar />
              </RotaProtegida>
            }
          />
          <Route
            path="/financeiro/funcionarios"
            element={
              <RotaProtegida somenteAdmin>
                <Funcionarios />
              </RotaProtegida>
            }
          />
          <Route
            path="/financeiro/fornecedores"
            element={
              <RotaProtegida somenteAdmin>
                <Fornecedores />
              </RotaProtegida>
            }
          />
          <Route
            path="/financeiro/taloes"
            element={
              <RotaProtegida somenteAdmin>
                <Taloes />
              </RotaProtegida>
            }
          />
          <Route
            path="/relatorios"
            element={
              <RotaProtegida somenteAdmin>
                <Relatorios />
              </RotaProtegida>
            }
          />
          <Route
            path="/usuarios"
            element={
              <RotaProtegida somenteAdmin>
                <Usuarios />
              </RotaProtegida>
            }
          />
          <Route
            path="/configuracoes"
            element={
              <RotaProtegida somenteAdmin>
                <Configuracoes />
              </RotaProtegida>
            }
          />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
