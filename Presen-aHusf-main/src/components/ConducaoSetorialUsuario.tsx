import { useEffect, useState } from 'react'
import { mensagemSetorial } from '../lib/sectorHuddles'
import { supabase } from '../lib/supabase'

export function ConducaoSetorialUsuario({
  usuarioId,
  podeLiberar,
}: {
  usuarioId: string
  podeLiberar: boolean
}) {
  const [habilitado, setHabilitado] = useState<boolean | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    let ativo = true

    async function carregar() {
      const { data, error } = await supabase.rpc('admin_conducao_setorial', {
        p_usuario_id: usuarioId,
      })
      if (error) throw error
      if (ativo) setHabilitado(data === true)
    }

    void carregar().catch(error => {
      if (ativo) setErro(mensagemSetorial(error))
    })
    return () => { ativo = false }
  }, [usuarioId])

  async function alterar(liberar: boolean) {
    if (salvando || habilitado === null) return
    const anterior = habilitado
    setHabilitado(liberar)
    setSalvando(true)
    setErro('')
    setAviso('')

    try {
      const { data, error } = await supabase.rpc('admin_conducao_setorial', {
        p_usuario_id: usuarioId,
        p_habilitar: liberar,
      })
      if (error) throw error
      setHabilitado(data === true)
      setAviso(liberar ? 'Acesso à condução liberado.' : 'Acesso à condução removido.')
    } catch (error) {
      setHabilitado(anterior)
      setErro(mensagemSetorial(error))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <section className="admin-conducao" aria-label="Condução de Huddle" aria-busy={salvando}>
      <div className="admin-edit-section-title">
        <strong>Condução de Huddle</strong>
      </div>
      <label>
        <input
          type="checkbox"
          disabled={habilitado === null || salvando || (!podeLiberar && !habilitado)}
          checked={habilitado === true}
          onChange={event => { void alterar(event.target.checked) }}
          aria-describedby="admin-conducao-ajuda"
        />
        Acesso exclusivo à tela de condução
      </label>
      <p id="admin-conducao-ajuda">
        {podeLiberar
          ? 'Ao entrar, a pessoa poderá criar, exibir o QR Code e encerrar reuniões do próprio setor.'
          : 'A liberação exige um colaborador ativo vinculado a um setor ativo.'}
      </p>
      {aviso && <p role="status">{aviso}</p>}
      {erro && <p className="scanner-error" role="alert">{erro}</p>}
    </section>
  )
}
