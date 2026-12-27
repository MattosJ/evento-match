import { Route, Routes } from 'react-router-dom';
import { AppHeader } from './components/AppHeader';
import { GroupPage } from './pages/GroupPage';
import { HomePage } from './pages/HomePage';
import { MyGroupsPage } from './pages/MyGroupsPage';

export default function App() {
  return (
    <>
      <AppHeader />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/my-groups" element={<MyGroupsPage />} />
        <Route path="/g/:code" element={<GroupPage />} />
        <Route path="*" element={<p className="muted center">Página não encontrada.</p>} />
      </Routes>
    </>
  );
}
