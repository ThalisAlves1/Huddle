import { jsPDF } from 'jspdf'
import { autoTable } from 'jspdf-autotable'
import { formatarDataSetorial } from './sectorHuddles'

type ReuniaoRelatorio = {
  id: string
  titulo: string
  setor_nome: string
  criado_em: string
  expira_em: string
  encerrado_em: string | null
}

type PresencaRelatorio = {
  nome: string
  setor_nome: string
  cargo: string
  confirmado_em: string
}

export function gerarPdfPresencaSetorial(reuniao: ReuniaoRelatorio, presencas: PresencaRelatorio[]) {
  if (!reuniao.encerrado_em && Date.now() < new Date(reuniao.expira_em).getTime()) {
    throw new Error('Encerre as confirmações antes de baixar o relatório.')
  }

  const documento = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const largura = documento.internal.pageSize.getWidth()
  const margem = 16
  const larguraConteudo = largura - margem * 2
  const emitidoEm = formatarDataSetorial(new Date().toISOString())
  const encerradoEm = formatarDataSetorial(reuniao.encerrado_em || reuniao.expira_em)
  documento.setProperties({ title: `Presenças - ${reuniao.titulo}`, subject: 'Relatório de presença do huddle setorial', author: 'Huddle' })

  documento.setFillColor(6, 100, 94)
  documento.rect(0, 0, largura, 28, 'F')
  documento.setTextColor(255, 255, 255)
  documento.setFont('helvetica', 'bold')
  documento.setFontSize(11)
  documento.text('HUDDLE SETORIAL', margem, 12)
  documento.setFontSize(17)
  documento.text('Relatório de presença', margem, 22)

  let y = 40
  function texto(valor: string, tamanho = 10, negrito = false) {
    documento.setFont('helvetica', negrito ? 'bold' : 'normal')
    documento.setFontSize(tamanho)
    documento.setTextColor(23, 35, 56)
    const linhas = documento.splitTextToSize(valor, larguraConteudo)
    documento.text(linhas, margem, y)
    y += linhas.length * tamanho * .45 + 3
  }
  texto(reuniao.titulo, 15, true)
  texto(`Setor: ${reuniao.setor_nome}`)
  texto(`Início: ${formatarDataSetorial(reuniao.criado_em)} | Encerramento: ${encerradoEm}`)
  texto(`Total de presenças confirmadas: ${presencas.length}`, 11, true)

  const ordenadas = [...presencas].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  autoTable(documento, {
    startY: y + 3,
    margin: { left: margem, right: margem, top: 18, bottom: 22 },
    head: [['Nome', 'Setor', 'Cargo', 'Confirmação']],
    body: ordenadas.length ? ordenadas.map(p => [
      p.nome, p.setor_nome, p.cargo || '-', formatarDataSetorial(p.confirmado_em),
    ]) : [[{ content: 'Nenhuma presença confirmada nesta reunião.', colSpan: 4 }]],
    theme: 'striped',
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 3, overflow: 'linebreak', valign: 'middle' },
    headStyles: { fillColor: [6, 100, 94], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [240, 247, 246] },
    columnStyles: { 0: { cellWidth: 56 }, 1: { cellWidth: 44 }, 2: { cellWidth: 40 }, 3: { cellWidth: 38 } },
    rowPageBreak: 'avoid',
  })

  const totalPaginas = documento.getNumberOfPages()
  for (let pagina = 1; pagina <= totalPaginas; pagina++) {
    documento.setPage(pagina)
    const altura = documento.internal.pageSize.getHeight()
    documento.setDrawColor(220, 227, 239)
    documento.line(margem, altura - 17, largura - margem, altura - 17)
    documento.setFont('helvetica', 'normal')
    documento.setFontSize(8)
    documento.setTextColor(90, 105, 125)
    documento.text(`Emitido em ${emitidoEm} (horário de Brasília)`, margem, altura - 11)
    documento.text(`Página ${pagina} de ${totalPaginas}`, largura - margem, altura - 11, { align: 'right' })
  }
  return documento
}
