import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'

type ConsultaAcesso = {
  chave: string
  destino: 'conducao' | 'painel' | 'erro'
}

export function ProtectedRoute({
  children,
  somenteConducao = false,
}: {
  children: ReactNode
  somenteConducao?: boolean
}) {
  const {
    user,
    loading,
  } = useAuth()
  const { key } = useLocation()
  const chave = user ? `${user.id}:${key}` : ''
  const [acesso, setAcesso] = useState<ConsultaAcesso | null>(null)

  useEffect(() => {
    if (!chave) return
    let ativo = true

    async function consultarAcesso() {
      const { data, error } = await supabase.rpc('tem_conducao_exclusiva_setorial')
      if (ativo) {
        setAcesso({
          chave,
          destino: error || typeof data !== 'boolean' ? 'erro' : data ? 'conducao' : 'painel',
        })
      }
    }

    void consultarAcesso().catch(() => {
      if (ativo) setAcesso({ chave, destino: 'erro' })
    })
    return () => { ativo = false }
  }, [chave])

  if (loading || (user && acesso?.chave !== chave)) {
    return (
      <div className="loading-page">
        <div className="spinner" />
        <p>Carregando...</p>
      </div>
    )
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
      />
    )
  }

  if (acesso?.destino === 'erro') {
    return (
      <main className="loading-page">
        <p role="alert">Não foi possível verificar seu acesso.</p>
        <button type="button" onClick={() => window.location.reload()}>Tentar novamente</button>
      </main>
    )
  }

  if (acesso?.destino === 'conducao' && !somenteConducao) {
    return <Navigate to="/conduzir-huddle" replace />
  }

  if (acesso?.destino === 'painel' && somenteConducao) {
    return <Navigate to="/" replace />
  }

  return children
}
