import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import QRCode from 'qrcode'
import { supabase } from '../lib/supabase'
import { formatarDataSetorial, mensagemSetorial, type SetorSetorial } from '../lib/sectorHuddles'
import '../styles/sector-huddles.css'
import '../styles/sector-huddle-action.css'

type Reuniao = {
  id: string; token: string; titulo: string; setor_nome: string; criado_em: string
  expira_em: string; encerrado_em: string | null; total_confirmado: number
}
type Presenca = { id: string; nome: string; setor_nome: string; cargo: string; confirmado_em: string }
function aberta(h: Reuniao) { return !h.encerrado_em && Date.now() < new Date(h.expira_em).getTime() }

export function SetorialPage() {
  const [reunioes, setReunioes] = useState<Reuniao[]>([])
  const [setores, setSetores] = useState<SetorSetorial[]>([])
  const [selecionada, setSelecionada] = useState('')
  const [presencas, setPresencas] = useState<Presenca[]>([])
  const [titulo, setTitulo] = useState('Huddle setorial')
  const [setor, setSetor] = useState('')
  const [duracao, setDuracao] = useState(60)
  const [loading, setLoading] = useState(true)
  const [autorizado, setAutorizado] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [erroPresencas, setErroPresencas] = useState('')
  const [loadingPresencas, setLoadingPresencas] = useState(false)
  const [gerandoPdf, setGerandoPdf] = useState(false)
  const [erroPdf, setErroPdf] = useState('')
  const [qr, setQr] = useState('')
  const [aviso, setAviso] = useState('')
  const mutacaoEmCurso = useRef(false)
  const pdfEmCurso = useRef(false)
  const reuniao = reunioes.find(h => h.id === selecionada)
  const link = reuniao ? `${window.location.origin}/setorial/presenca/${reuniao.token}` : ''

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_huddles_setoriais')
    if (error) throw error
    setReunioes(data.reunioes)
    setSetores(data.setores)
    setSetor(atual => atual || data.setores[0]?.id || '')
    setSelecionada(atual => atual || data.reunioes[0]?.id || '')
    setAutorizado(true)
  }, [])

  useEffect(() => {
    // Inicializa o painel com os dados externos do Supabase.
    // oxlint-disable-next-line react/set-state-in-effect
    void carregar().catch(e => setErro(mensagemSetorial(e))).finally(() => setLoading(false))
  }, [carregar])

  useEffect(() => {
    if (!selecionada) return
    let ativo = true
    // Evita exibir participantes da reunião anterior durante a consulta.
    // oxlint-disable-next-line react/set-state-in-effect
    setPresencas([])
    setErroPresencas('')
    setLoadingPresencas(true)
    async function atualizar() {
      try {
        const { data, error } = await supabase.rpc('get_presencas_setoriais', { p_huddle_id: selecionada })
        if (error) throw error
        if (ativo) { setPresencas(data); setErroPresencas('') }
      } catch (error) {
        if (ativo) setErroPresencas(mensagemSetorial(error))
      } finally {
        if (ativo) setLoadingPresencas(false)
      }
    }
    void atualizar()
    const intervalo = window.setInterval(() => { void atualizar(); void carregar().catch(e => { if (ativo) setErro(mensagemSetorial(e)) }) }, 10000)
    return () => { ativo = false; window.clearInterval(intervalo) }
  }, [selecionada, carregar])

  useEffect(() => {
    let ativo = true
    // O QR anterior deixa de ser válido ao selecionar outra reunião.
    // oxlint-disable-next-line react/set-state-in-effect
    setQr('')
    setAviso('')
    setErroPdf('')
    if (link) void QRCode.toDataURL(link, { width: 400, margin: 2 }).then(imagem => {
      if (ativo) setQr(imagem)
    }).catch(e => { if (ativo) setErro(mensagemSetorial(e)) })
    return () => { ativo = false }
  }, [link])

  async function criar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (mutacaoEmCurso.current) return
    mutacaoEmCurso.current = true
    setOcupado(true)
    setErro('')
    try {
      const { data, error } = await supabase.rpc('criar_huddle_setorial', {
        p_titulo: titulo.trim(), p_setor_id: setor, p_duracao_minutos: duracao,
      })
      if (error) throw error
      setSelecionada(data.id)
      await carregar()
    } catch (error) { setErro(mensagemSetorial(error)) }
    finally { mutacaoEmCurso.current = false; setOcupado(false) }
  }

  async function encerrar() {
    if (!reuniao || mutacaoEmCurso.current) return
    mutacaoEmCurso.current = true
    setOcupado(true)
    setErro('')
    try {
      const { error } = await supabase.rpc('encerrar_huddle_setorial', { p_huddle_id: reuniao.id })
      if (error) throw error
      await carregar()
    } catch (error) { setErro(mensagemSetorial(error)) }
    finally { mutacaoEmCurso.current = false; setOcupado(false) }
  }

  async function copiar() {
    try { await navigator.clipboard.writeText(link); setAviso('Link copiado.') }
    catch { setAviso('Copie o endereço exibido abaixo do QR code.') }
  }

  async function baixarRelatorio() {
    if (!reuniao || aberta(reuniao) || pdfEmCurso.current) return
    const reuniaoRelatorio = reuniao
    pdfEmCurso.current = true
    setGerandoPdf(true)
    setErroPdf('')
    try {
      // Consulta a lista final para incluir confirmações feitas imediatamente antes do encerramento.
      const { data, error } = await supabase.rpc('get_presencas_setoriais', { p_huddle_id: reuniaoRelatorio.id })
      if (error) throw error
      if (!Array.isArray(data)) throw new Error('Não foi possível carregar as presenças para o relatório.')
      const { gerarPdfPresencaSetorial } = await import('../lib/sectorHuddlePdf')
      const documento = gerarPdfPresencaSetorial(reuniaoRelatorio, data as Presenca[])
      documento.save(`presencas-setorial-${reuniaoRelatorio.id}.pdf`)
    } catch (error) {
      setErroPdf(`Não foi possível baixar o relatório. ${mensagemSetorial(error)}`)
    } finally {
      pdfEmCurso.current = false
      setGerandoPdf(false)
    }
  }

  return (
    <main className="setorial-page">
      <header className="setorial-header"><div><span className="setorial-eyebrow">HUDDLE</span><h1>Reuniões setoriais</h1><p>Presença por QR code, sem login para os participantes.</p></div><Link to="/">Voltar ao painel</Link></header>
      {erro && <p className="setorial-error" role="alert">{erro}</p>}
      {loading ? <p role="status">Carregando reuniões...</p> : autorizado && <>
        <section className="setorial-card">
          <h2>Criar reunião</h2>
          <form className="setorial-form setorial-create" onSubmit={criar}>
            <fieldset disabled={ocupado}>
              <label>Título<input required minLength={3} maxLength={120} value={titulo} onChange={e => setTitulo(e.target.value)} /></label>
              <label>Setor da reunião<select required value={setor} onChange={e => setSetor(e.target.value)}><option value="">Selecione</option>{setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></label>
              <label>Prazo para confirmar (minutos)<input type="number" required min={5} max={1440} step={1} value={duracao} onChange={e => setDuracao(Number(e.target.value))} /></label>
            </fieldset>
            {!setores.length && <p>Nenhum setor ativo disponível. Solicite ao administrador a vinculação do seu perfil a um setor.</p>}
            <button type="submit" className="sector-huddle-action" disabled={ocupado || !setores.length} aria-busy={ocupado}>
              <span className="sector-huddle-action__icon" aria-hidden="true">
                {ocupado ? <span className="sector-huddle-action__spinner" /> : '+'}
              </span>
              <span>{ocupado ? 'Criando huddle...' : 'Criar huddle setorial e gerar QR code'}</span>
            </button>
          </form>
        </section>
        <div className="setorial-grid">
          <section className="setorial-card"><h2>Reuniões criadas</h2>
            {!reunioes.length && <p>Nenhuma reunião setorial criada.</p>}
            <div className="setorial-meetings">{reunioes.map(h => <button key={h.id} className={selecionada === h.id ? 'selected' : ''} onClick={() => setSelecionada(h.id)}>
              <strong>{h.titulo}</strong><span>{h.setor_nome} · {formatarDataSetorial(h.criado_em)}</span><span>{aberta(h) ? 'Aberta' : 'Encerrada'} · {h.total_confirmado} confirmações</span>
            </button>)}</div>
          </section>
          {reuniao && <section className="setorial-card setorial-qr"><h2>{reuniao.titulo}</h2><p>{reuniao.setor_nome}</p>
            {aberta(reuniao) ? <>
              <p>Escaneie com a câmera do celular para confirmar presença.</p>
              {qr && <img src={qr} alt={`QR code para presença em ${reuniao.titulo}`} />}
              <a className="setorial-url" href={link} target="_blank" rel="noreferrer">{link}</a>
              <p>Disponível até {formatarDataSetorial(reuniao.expira_em)}</p>
              <div className="setorial-actions"><button onClick={copiar}>Copiar link</button>{qr && <a download={`qr-setorial-${reuniao.id}.png`} href={qr}>Baixar QR code</a>}<button disabled={ocupado} onClick={encerrar}>Encerrar confirmações</button></div>
              {aviso && <p role="status">{aviso}</p>}
            </> : <>
              <p>Confirmações encerradas. O relatório de presença está disponível para download.</p>
              <button type="button" className="sector-huddle-action" disabled={gerandoPdf} aria-busy={gerandoPdf} onClick={baixarRelatorio}>
                <span className="sector-huddle-action__icon" aria-hidden="true">
                  {gerandoPdf ? <span className="sector-huddle-action__spinner" /> : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5" /></svg>}
                </span>
                <span>{gerandoPdf ? 'Gerando relatório...' : 'Baixar relatório de presença em PDF'}</span>
              </button>
              {erroPdf && <p className="setorial-error" role="alert">{erroPdf}</p>}
            </>}
          </section>}
        </div>
        {reuniao && <section className="setorial-card"><h2>Presenças · {reuniao.titulo}</h2><p>A lista atualiza a cada 10 segundos.</p>
          {erroPresencas && <p className="setorial-error" role="alert">{erroPresencas}</p>}
          {loadingPresencas ? <p role="status">Carregando presenças...</p> : <><p>{presencas.length} presenças confirmadas</p><div className="setorial-table"><table><thead><tr><th>Nome</th><th>Setor</th><th>Cargo</th><th>Confirmação</th></tr></thead><tbody>
            {presencas.map(p => <tr key={p.id}><td>{p.nome}</td><td>{p.setor_nome}</td><td>{p.cargo}</td><td>{formatarDataSetorial(p.confirmado_em)}</td></tr>)}
            {!presencas.length && !erroPresencas && <tr><td colSpan={4}>Nenhuma presença confirmada ainda.</td></tr>}
          </tbody></table></div></>}
        </section>}
      </>}
    </main>
  )
}
