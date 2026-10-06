export type SetorSetorial = { id: string; nome: string }

export function mensagemSetorial(error: unknown) {
  return typeof error === 'object' && error !== null && 'message' in error
    ? String(error.message)
    : 'Não foi possível concluir a solicitação. Tente novamente.'
}

export function formatarDataSetorial(valor: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
  }).format(new Date(valor))
}
