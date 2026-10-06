import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { supabase } from '../lib/supabase'
import { formatarDataSetorial, mensagemSetorial, type SetorSetorial } from '../lib/sectorHuddles'
import logo from '../assets/logo-huddle-horizontal.png'
import '../styles/sector-huddles.css'

type ReuniaoPublica = {
  titulo: string; setor_id: string; setor_nome: string; expira_em: string; setores: SetorSetorial[]
}

export function PresencaSetorialPage() {
  const { token = '' } = useParams()
  const [reuniao, setReuniao] = useState<ReuniaoPublica | null>(null)
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [nome, setNome] = useState('')
  const [setor, setSetor] = useState('')
  const [cargo, setCargo] = useState('')
  const [aceite, setAceite] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [confirmadoEm, setConfirmadoEm] = useState('')
  const envioEmCurso = useRef(false)
  const chaveEnvio = useRef('')

  useEffect(() => {
    let ativo = true
    // Limpa os dados da reunião anterior quando o link público muda.
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true)
    setReuniao(null)
    setErro('')
    setNome('')
    setCargo('')
    setAceite(false)
    setConfirmadoEm('')
    chaveEnvio.current = ''
    async function carregar() {
      try {
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
          throw new Error('Link de reunião inválido. Escaneie novamente o QR code fornecido pelo responsável.')
        }
        const { data, error } = await supabase.rpc('get_huddle_setorial_publico', { p_token: token })
        if (error) throw error
        if (ativo) {
          setReuniao(data as ReuniaoPublica)
          setSetor(data.setor_id)
        }
      } catch (error) {
        if (ativo) setErro(mensagemSetorial(error))
      } finally {
        if (ativo) setLoading(false)
      }
    }
    void carregar()
    return () => { ativo = false }
  }, [token])

  async function confirmar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (envioEmCurso.current || !aceite) return
    envioEmCurso.current = true
    setEnviando(true)
    setErro('')
    try {
      // Reutiliza a chave em tentativas após falha de rede, inclusive após recarregar.
      if (!chaveEnvio.current) {
        try { chaveEnvio.current = sessionStorage.getItem(`setorial-envio-${token}`) || '' } catch { /* armazenamento opcional */ }
        if (!chaveEnvio.current) chaveEnvio.current = crypto.randomUUID()
        try { sessionStorage.setItem(`setorial-envio-${token}`, chaveEnvio.current) } catch { /* mantém a chave em memória */ }
      }
      const { data, error } = await supabase.rpc('confirmar_presenca_setorial', {
        p_token: token, p_nome: nome.trim(), p_setor_id: setor,
        p_cargo: cargo.trim(), p_aceite: aceite, p_chave_envio: chaveEnvio.current,
      })
      if (error) throw error
      setConfirmadoEm(data.confirmado_em)
    } catch (error) {
      setErro(mensagemSetorial(error))
    } finally {
      envioEmCurso.current = false
      setEnviando(false)
    }
  }

  return (
    <main className="setorial-page setorial-public">
      <img className="setorial-logo" src={logo} alt="Huddle" />
      <section className="setorial-card">
        <span className="setorial-eyebrow">REUNIÃO SETORIAL</span>
        {loading ? <p role="status">Carregando reunião...</p> : confirmadoEm ? (
          <div role="status">
            <h1>Presença confirmada</h1>
            <p>Sua participação em <strong>{reuniao?.titulo}</strong> foi registrada.</p>
            <p>{formatarDataSetorial(confirmadoEm)}</p>
            <p>Você já pode fechar esta página.</p>
          </div>
        ) : reuniao ? (
          <>
            <h1>{reuniao.titulo}</h1>
            <p>{reuniao.setor_nome} · Confirmações até {formatarDataSetorial(reuniao.expira_em)}</p>
            <p>Preencha seus dados para registrar a presença. Não é necessário criar conta.</p>
            <form onSubmit={confirmar} className="setorial-form">
              <fieldset disabled={enviando}>
                <label>Nome completo<input autoComplete="name" required minLength={3} maxLength={120} value={nome} onChange={e => setNome(e.target.value)} /></label>
                <label>Seu setor<select required value={setor} onChange={e => setSetor(e.target.value)}>
                  <option value="">Selecione seu setor</option>
                  {reuniao.setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
                </select></label>
                <label>Cargo<input autoComplete="organization-title" required minLength={2} maxLength={100} value={cargo} onChange={e => setCargo(e.target.value)} /></label>
                <label className="setorial-checkbox"><input type="checkbox" required checked={aceite} onChange={e => setAceite(e.target.checked)} />
                  <span>Confirmo que participei deste huddle setorial.</span>
                </label>
              </fieldset>
              {erro && <p className="setorial-error" role="alert">{erro}</p>}
              <button className="setorial-primary" disabled={enviando || !aceite}>{enviando ? 'Registrando...' : 'Confirmar presença'}</button>
            </form>
          </>
        ) : <><h1>Não foi possível acessar a reunião</h1><p className="setorial-error" role="alert">{erro}</p><p>Solicite um QR code válido ao responsável.</p></>}
      </section>
    </main>
  )
}
