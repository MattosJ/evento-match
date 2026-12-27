import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';

interface JoinGroupCardProps {
  isLoggedIn: boolean;
}

export function JoinGroupCard({ isLoggedIn }: JoinGroupCardProps) {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const clean = code.trim().toUpperCase();
    if (clean.length === 0) return;

    // Sem sessão: guarda o código e pede login; o callback volta para cá.
    if (!isLoggedIn) {
      sessionStorage.setItem('pending_group_code', clean);
      window.location.href = '/api/auth/google';
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const { group } = await api.joinGroup(clean);
      navigate(`/g/${group.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro inesperado');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card join-card" id="entrar-em-grupo">
      <h2>Entrar em um grupo</h2>
      <form className="form" onSubmit={handleSubmit}>
        <div className="row join-row">
          <label className="grow">
            Código do grupo
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="Ex.: K7QP2M"
              maxLength={12}
              required
            />
          </label>
          <button className="button" disabled={busy || code.trim().length === 0}>
            Entrar
          </button>
        </div>
        {error !== null && <p className="error">{error}</p>}
      </form>
    </section>
  );
}
