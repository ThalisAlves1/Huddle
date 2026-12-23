import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import QRCode from 'qrcode'
import { useAuth } from '../hooks/useAuth'
import { formatarDataSetorial, mensagemSetorial, type SetorSetorial } from '../lib/sectorHuddles'
import { supabase } from '../lib/supabase'
import '../styles/sector-huddles.css'

type ReuniaoAtiva = {
  id: string
  token: string
  titulo: string
  expira_em: string
}

type PainelConducao = {
  setor: SetorSetorial | null
  reuniao: ReuniaoAtiva | null
}

export function ConducaoSetorialPage() {
  const navigate = useNavigate()
  const { logout } = useAuth()
  const [painel, setPainel] = useState<PainelConducao | null>(null)
  const [titulo, setTitulo] = useState('Huddle setorial')
  const [duracao, setDuracao] = useState(60)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [imagem, setImagem] = useState<{ link: string; src: string } | null>(null)
  const versao = useRef(0)
  const mutacao = useRef(false)

  const setor = painel?.setor
  const reuniao = painel?.reuniao
  const link = reuniao ? `${window.location.origin}/setorial/presenca/${reuniao.token}` : ''
  const qr = imagem && imagem.link === link ? imagem.src : ''

  useEffect(() => {
    let ativo = true

    async function atualizar() {
      if (mutacao.current) return
      const consulta = ++versao.current
      const { data, error } = await supabase.rpc('get_conducao_huddle_setorial')
      if (!ativo || consulta !== versao.current) return
      if (error?.code === '42501') {
        void navigate('/', { replace: true })
      } else if (error) {
        setErro(mensagemSetorial(error))
      } else {
        setPainel(data)
      }
    }

    function consultar() {
      void atualizar().catch(error => {
        if (ativo) setErro(mensagemSetorial(error))
      })
    }

    consultar()
    const intervalo = window.setInterval(consultar, 10000)
    return () => {
      ativo = false
      window.clearInterval(intervalo)
    }
  }, [navigate])

  useEffect(() => {
    if (!link) return
    let ativo = true

    void QRCode.toDataURL(link, { width: 400, margin: 2 }).then(src => {
      if (ativo) setImagem({ link, src })
    }).catch(error => {
      if (ativo) setErro(mensagemSetorial(error))
    })
    return () => { ativo = false }
  }, [link])

  async function alterarReuniao(operacao: () => Promise<void>) {
    if (mutacao.current) return
    mutacao.current = true
    versao.current++
    setOcupado(true)
    setErro('')
    setAviso('')

    try {
      await operacao()
    } catch (error) {
      setErro(mensagemSetorial(error))
    } finally {
      mutacao.current = false
      setOcupado(false)
    }
  }

  function criar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!setor) return

    void alterarReuniao(async () => {
      const { data, error } = await supabase.rpc('criar_huddle_setorial', {
        p_titulo: titulo.trim(),
        p_setor_id: setor.id,
        p_duracao_minutos: duracao,
      })
      if (error) throw error
      setPainel({ setor, reuniao: data })
    })
  }

  function encerrar() {
    if (!reuniao) return

    void alterarReuniao(async () => {
      const { error } = await supabase.rpc('encerrar_huddle_setorial', {
        p_huddle_id: reuniao.id,
      })
      if (error) throw error
      setPainel({ setor: setor ?? null, reuniao: null })
      setAviso('Confirmações encerradas.')
    })
  }

  async function copiarLink() {
    try {
      await navigator.clipboard.writeText(link)
      setAviso('Link copiado.')
    } catch {
      setAviso('Você pode copiar o endereço exibido abaixo do QR Code.')
    }
  }

  return (
    <main className="setorial-page setorial-conducao">
      <header className="setorial-header">
        <div>
          <h1>Conduzir Huddle</h1>
          {setor && <p>{setor.nome}</p>}
        </div>
        <button type="button" onClick={logout}>Sair</button>
      </header>

      {erro && <p className="setorial-error" role="alert">{erro}</p>}
      {aviso && <p role="status">{aviso}</p>}
      {!painel && !erro && <p role="status">Carregando Huddle...</p>}

      {painel && !setor && !reuniao && (
        <section className="setorial-card">
          <p>Seu cadastro precisa estar vinculado a um setor ativo para criar reuniões.</p>
        </section>
      )}

      {setor && !reuniao && (
        <form className="setorial-card setorial-form" onSubmit={criar}>
          <fieldset disabled={ocupado}>
            <label>
              Título
              <input required minLength={3} maxLength={120} value={titulo} onChange={event => setTitulo(event.target.value)} />
            </label>
            <label>
              Prazo para confirmar (minutos)
              <input type="number" required min={5} max={1440} value={duracao || ''} onChange={event => setDuracao(Number(event.target.value))} />
            </label>
          </fieldset>
          <button type="submit" className="setorial-primary" disabled={ocupado}>
            {ocupado ? 'Criando Huddle...' : 'Iniciar Huddle e gerar QR Code'}
          </button>
        </form>
      )}

      {reuniao && (
        <section className="setorial-card setorial-qr">
          <h2>{reuniao.titulo}</h2>
          <p>Escaneie com a câmera do celular para confirmar presença.</p>
          {qr && <img src={qr} alt="QR Code para confirmar presença no Huddle" />}
          <a className="setorial-url" href={link} target="_blank" rel="noreferrer">{link}</a>
          <p>Disponível até {formatarDataSetorial(reuniao.expira_em)}</p>
          <div className="setorial-actions">
            <button type="button" onClick={copiarLink}>Copiar link</button>
            {qr && <a href={qr} download={`qr-setorial-${reuniao.id}.png`}>Baixar QR Code</a>}
            <button type="button" disabled={ocupado} onClick={encerrar}>
              {ocupado ? 'Encerrando...' : 'Encerrar confirmações'}
            </button>
          </div>
        </section>
      )}
    </main>
  )
}
