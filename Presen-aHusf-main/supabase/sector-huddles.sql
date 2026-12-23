-- Execute no SQL Editor depois de setup.sql. Módulo independente dos huddles diários.
begin;

create table if not exists public.huddles_setoriais (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),
  titulo text not null check (char_length(btrim(titulo)) between 3 and 120),
  setor_id uuid not null references public.setores(id),
  responsavel_id uuid not null references public.profiles(id),
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  encerrado_em timestamptz
);

create table if not exists public.presencas_setoriais (
  id uuid primary key default gen_random_uuid(),
  huddle_id uuid not null references public.huddles_setoriais(id),
  nome text not null check (char_length(btrim(nome)) between 3 and 120),
  setor_id uuid not null references public.setores(id),
  setor_nome text not null,
  cargo text not null check (char_length(btrim(cargo)) between 2 and 100),
  aceite boolean not null check (aceite = true),
  aceite_texto text not null default 'Confirmo que participei deste huddle setorial.',
  confirmado_em timestamptz not null default now(),
  chave_envio uuid not null,
  unique (huddle_id, chave_envio)
);
create index if not exists huddles_setoriais_responsavel_idx on public.huddles_setoriais(responsavel_id, criado_em desc);
alter table public.huddles_setoriais enable row level security;
alter table public.presencas_setoriais enable row level security;
revoke all on public.huddles_setoriais, public.presencas_setoriais from anon, authenticated;

create table if not exists public.condutores_huddle_setorial (
  usuario_id uuid primary key references public.profiles(id) on delete cascade
);
alter table public.condutores_huddle_setorial enable row level security;
revoke all on public.condutores_huddle_setorial from public, anon, authenticated;

-- A troca de perfil, setor e status passa pelas funções administrativas.
revoke update on public.profiles from public, anon, authenticated;
revoke update (perfil, setor_id, ativo) on public.profiles from public, anon, authenticated;
grant update (nome, matricula, email) on public.profiles to authenticated;

create or replace function public.tem_conducao_exclusiva_setorial()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.condutores_huddle_setorial c
    join public.profiles p on p.id = c.usuario_id
    where p.id = auth.uid() and p.ativo and p.perfil = 'COLABORADOR'
  );
$$;

create or replace function public.admin_conducao_setorial(
  p_usuario_id uuid, p_habilitar boolean default null
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  if not public.usuario_e_admin() then
    raise exception 'Acesso permitido somente para administradores ativos.' using errcode = '42501';
  end if;

  if p_habilitar is null then
    return exists (select 1 from public.condutores_huddle_setorial where usuario_id = p_usuario_id);
  end if;

  select * into p from public.profiles where id = p_usuario_id for no key update;
  if not found then
    raise exception 'Usuário não encontrado.';
  end if;

  if p_habilitar then
    if p.perfil <> 'COLABORADOR' or not p.ativo
      or not exists (select 1 from public.setores where id = p.setor_id and ativo) then
      raise exception 'Selecione um colaborador ativo vinculado a um setor ativo.';
    end if;
    insert into public.condutores_huddle_setorial (usuario_id) values (p.id)
    on conflict (usuario_id) do nothing;
  else
    delete from public.condutores_huddle_setorial where usuario_id = p.id;
  end if;
  return p_habilitar;
end;
$$;

create or replace function public.get_conducao_huddle_setorial()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.tem_conducao_exclusiva_setorial() then
    raise exception 'O acesso à condução do Huddle precisa ser liberado pelo administrador.'
      using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'setor', (select jsonb_build_object('id', s.id, 'nome', s.nome)
        from public.setores s where s.id = p.setor_id and s.ativo),
      'reuniao', (select jsonb_build_object('id', h.id, 'token', h.token, 'titulo', h.titulo,
        'expira_em', h.expira_em)
        from public.huddles_setoriais h
        where h.responsavel_id = p.id and h.setor_id = p.setor_id
          and h.encerrado_em is null and h.expira_em > now()
        order by h.criado_em desc, h.id desc limit 1)
    )
    from public.profiles p where p.id = auth.uid()
  );
end;
$$;

create or replace function public.setorial_exigir_responsavel()
returns public.profiles language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  -- Serializa mudanças de acesso, criação e encerramento para o mesmo responsável.
  select * into p from public.profiles where id = auth.uid() and ativo for no key update;
  if not found or (p.perfil not in ('LIDER', 'ADMIN') and not public.tem_conducao_exclusiva_setorial()) then
    raise exception 'Você não tem permissão para conduzir Huddles setoriais.' using errcode = '42501';
  end if;
  return p;
end;
$$;

create or replace function public.setorial_exigir_gestor()
returns public.profiles language plpgsql stable security definer set search_path = public as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid() and ativo;
  if not found or p.perfil not in ('LIDER', 'ADMIN') then
    raise exception 'Acesso permitido somente para líderes e administradores ativos.';
  end if;
  return p;
end;
$$;

create or replace function public.criar_huddle_setorial(p_titulo text, p_setor_id uuid, p_duracao_minutos integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.profiles; h public.huddles_setoriais;
begin
  p := public.setorial_exigir_responsavel();
  if p.perfil <> 'ADMIN' and p.setor_id is distinct from p_setor_id then
    raise exception 'Crie reuniões somente para o seu setor.';
  end if;
  if not exists (select 1 from public.setores where id = p_setor_id and ativo) then
    raise exception 'Selecione um setor ativo.';
  end if;
  if p_titulo is null or char_length(btrim(p_titulo)) not between 3 and 120 then
    raise exception 'Informe um título entre 3 e 120 caracteres.';
  end if;
  if p_duracao_minutos is null or p_duracao_minutos not between 5 and 1440 then
    raise exception 'A duração deve ser entre 5 e 1440 minutos.';
  end if;
  if p.perfil = 'COLABORADOR' then
    select * into h from public.huddles_setoriais
    where responsavel_id = p.id and setor_id = p_setor_id and encerrado_em is null and expira_em > now()
    order by criado_em desc, id desc limit 1;
    if found then return to_jsonb(h); end if;
  end if;
  insert into public.huddles_setoriais(titulo, setor_id, responsavel_id, expira_em)
  values (btrim(p_titulo), p_setor_id, p.id, now() + make_interval(mins => p_duracao_minutos)) returning * into h;
  return to_jsonb(h);
end;
$$;

create or replace function public.get_huddles_setoriais()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.profiles;
begin
  p := public.setorial_exigir_gestor();
  return jsonb_build_object(
    'setores', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome) order by s.nome)
      from public.setores s where s.ativo and (p.perfil = 'ADMIN' or s.id = p.setor_id)), '[]'::jsonb),
    'reunioes', coalesce((select jsonb_agg(to_jsonb(r) order by r.criado_em desc) from (
      select h.*, s.nome setor_nome,
        (select count(*) from public.presencas_setoriais pr where pr.huddle_id = h.id) total_confirmado
      from public.huddles_setoriais h join public.setores s on s.id = h.setor_id
      where p.perfil = 'ADMIN' or h.responsavel_id = p.id
    ) r), '[]'::jsonb));
end;
$$;

create or replace function public.get_presencas_setoriais(p_huddle_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.profiles;
begin
  p := public.setorial_exigir_gestor();
  if not exists (select 1 from public.huddles_setoriais where id = p_huddle_id and (p.perfil = 'ADMIN' or responsavel_id = p.id)) then
    raise exception 'Reunião não encontrada ou acesso não permitido.';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', pr.id, 'nome', pr.nome, 'setor_nome', pr.setor_nome,
    'cargo', pr.cargo, 'confirmado_em', pr.confirmado_em) order by pr.confirmado_em)
    from public.presencas_setoriais pr where pr.huddle_id = p_huddle_id), '[]'::jsonb);
end;
$$;

create or replace function public.encerrar_huddle_setorial(p_huddle_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  p := public.setorial_exigir_responsavel();
  update public.huddles_setoriais set encerrado_em = coalesce(encerrado_em, now())
  where id = p_huddle_id and (p.perfil = 'ADMIN'
    or (responsavel_id = p.id and (p.perfil = 'LIDER' or setor_id = p.setor_id)));
  if not found then raise exception 'Reunião não encontrada ou acesso não permitido.'; end if;
end;
$$;

create or replace function public.get_huddle_setorial_publico(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare h public.huddles_setoriais;
begin
  select * into h from public.huddles_setoriais where token = p_token;
  if not found then raise exception 'Link de reunião inválido.'; end if;
  if h.encerrado_em is not null or now() >= h.expira_em then raise exception 'As confirmações desta reunião foram encerradas.'; end if;
  return jsonb_build_object('titulo', h.titulo, 'setor_id', h.setor_id,
    'setor_nome', (select nome from public.setores where id = h.setor_id), 'expira_em', h.expira_em,
    'setores', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome) order by s.nome)
      from public.setores s where s.ativo), '[]'::jsonb));
end;
$$;

create or replace function public.confirmar_presenca_setorial(
  p_token uuid, p_nome text, p_setor_id uuid, p_cargo text, p_aceite boolean, p_chave_envio uuid
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare h public.huddles_setoriais; pr public.presencas_setoriais; v_setor text;
begin
  -- O bloqueio serializa confirmação e encerramento da mesma reunião.
  select * into h from public.huddles_setoriais where token = p_token for update;
  if not found then raise exception 'Link de reunião inválido.'; end if;
  if h.encerrado_em is not null or clock_timestamp() >= h.expira_em then raise exception 'As confirmações desta reunião foram encerradas.'; end if;
  if p_aceite is distinct from true then raise exception 'Confirme que participou do huddle.'; end if;
  if p_nome is null or char_length(btrim(p_nome)) not between 3 and 120 then raise exception 'Informe seu nome completo (3 a 120 caracteres).'; end if;
  if p_cargo is null or char_length(btrim(p_cargo)) not between 2 and 100 then raise exception 'Informe seu cargo (2 a 100 caracteres).'; end if;
  if p_chave_envio is null then raise exception 'Identificador de envio obrigatório.'; end if;
  select nome into v_setor from public.setores where id = p_setor_id and ativo;
  if not found then raise exception 'Selecione um setor ativo.'; end if;
  insert into public.presencas_setoriais(huddle_id, nome, setor_id, setor_nome, cargo, aceite, chave_envio)
  values(h.id, btrim(p_nome), p_setor_id, v_setor, btrim(p_cargo), true, p_chave_envio)
  on conflict (huddle_id, chave_envio) do nothing;
  select * into pr from public.presencas_setoriais where huddle_id = h.id and chave_envio = p_chave_envio;
  return jsonb_build_object('confirmado_em', pr.confirmado_em);
end;
$$;

revoke all on function public.setorial_exigir_gestor() from public, anon, authenticated;
revoke all on function public.setorial_exigir_responsavel() from public, anon, authenticated;
revoke all on function public.tem_conducao_exclusiva_setorial(), public.admin_conducao_setorial(uuid, boolean),
  public.get_conducao_huddle_setorial() from public, anon, authenticated;
grant execute on function public.tem_conducao_exclusiva_setorial(), public.admin_conducao_setorial(uuid, boolean),
  public.get_conducao_huddle_setorial() to authenticated;
revoke all on function public.criar_huddle_setorial(text, uuid, integer), public.get_huddles_setoriais(),
  public.get_presencas_setoriais(uuid), public.encerrar_huddle_setorial(uuid), public.get_huddle_setorial_publico(uuid),
  public.confirmar_presenca_setorial(uuid, text, uuid, text, boolean, uuid) from public, anon, authenticated;
grant execute on function public.criar_huddle_setorial(text, uuid, integer), public.get_huddles_setoriais(),
  public.get_presencas_setoriais(uuid), public.encerrar_huddle_setorial(uuid) to authenticated;
grant execute on function public.get_huddle_setorial_publico(uuid),
  public.confirmar_presenca_setorial(uuid, text, uuid, text, boolean, uuid) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
