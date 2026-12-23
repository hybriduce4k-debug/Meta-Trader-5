create table if not exists public.demo_bridge_accounts (
  login text primary key check (login ~ '^[0-9]{1,20}$'),
  state jsonb not null,
  updated_at bigint not null
);

create table if not exists public.demo_bridge_settings (
  key text primary key,
  value text not null
);

alter table public.demo_bridge_accounts enable row level security;
alter table public.demo_bridge_settings enable row level security;

revoke all on public.demo_bridge_accounts from anon, authenticated;
revoke all on public.demo_bridge_settings from anon, authenticated;
grant all on public.demo_bridge_accounts to service_role;
grant all on public.demo_bridge_settings to service_role;

create or replace function public.sync_demo_bridge_account(p_login text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  previous_state jsonb;
  next_state jsonb;
  previous_version bigint;
  incoming_version bigint;
  saved_version bigint;
  now_version bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  trade_app text;
  trade_snapshot jsonb;
  trade_snapshots jsonb;
  existing_trade_snapshot jsonb;
  merged_history jsonb;
  incoming_trade_version bigint;
  existing_trade_version bigint;
begin
  if p_login !~ '^[0-9]{1,20}$'
    or p_payload->>'accountKind' <> 'demo'
    or p_payload->>'login' <> p_login
    or jsonb_typeof(p_payload->'balance') <> 'number' then
    raise exception 'Invalid Demo account update';
  end if;

  insert into public.demo_bridge_accounts(login, state, updated_at)
  values (
    p_login,
    jsonb_build_object(
      'accountKind', 'demo',
      'login', p_login,
      'balance', 500,
      'equity', 500,
      'freeMargin', 500,
      'profit', 0,
      'positions', jsonb_build_array(),
      'pending', jsonb_build_array(),
      'balanceUpdatedAt', 0
    ),
    0
  )
  on conflict (login) do nothing;

  select state into previous_state
  from public.demo_bridge_accounts
  where login = p_login
  for update;

  previous_version := coalesce((previous_state->>'balanceUpdatedAt')::bigint, 0);
  incoming_version := coalesce(
    nullif(p_payload->>'balanceUpdatedAt', '')::bigint,
    now_version
  );
  next_state := previous_state || (p_payload - 'tradeApp' - 'tradeSnapshot');

  if incoming_version < previous_version then
    next_state := next_state || jsonb_build_object(
      'balance', previous_state->'balance',
      'balanceUpdatedAt', previous_version
    );
  else
    if p_payload->'balance' is distinct from previous_state->'balance' then
      saved_version := greatest(now_version, incoming_version);
    else
      saved_version := greatest(previous_version, incoming_version);
    end if;
    next_state := next_state || jsonb_build_object('balanceUpdatedAt', saved_version);
  end if;

  if p_payload ? 'tradeApp' or p_payload ? 'tradeSnapshot' then
    trade_app := p_payload->>'tradeApp';
    trade_snapshot := p_payload->'tradeSnapshot';
    if trade_app is null
      or trade_app not in ('piplab', 'deriv')
      or jsonb_typeof(trade_snapshot) is distinct from 'object'
      or jsonb_typeof(trade_snapshot->'updatedAt') is distinct from 'number'
      or (trade_snapshot->>'updatedAt')::numeric < 0
      or (trade_snapshot->>'updatedAt')::numeric > 9007199254740991
      or (trade_snapshot->>'updatedAt')::numeric <> trunc((trade_snapshot->>'updatedAt')::numeric)
      or jsonb_typeof(trade_snapshot->'positions') is distinct from 'array'
      or jsonb_typeof(trade_snapshot->'history') is distinct from 'array' then
      raise exception 'Invalid shared trade snapshot';
    end if;

    trade_snapshots := coalesce(previous_state->'tradeSnapshots', '{}'::jsonb);
    existing_trade_snapshot := coalesce(trade_snapshots->trade_app, '{}'::jsonb);
    incoming_trade_version := (trade_snapshot->>'updatedAt')::bigint;
    existing_trade_version := coalesce((existing_trade_snapshot->>'updatedAt')::bigint, 0);

    select coalesce(jsonb_agg(recent.deal order by (recent.deal->>'closeTime')::bigint desc), '[]'::jsonb)
    into merged_history
    from (
      select distinct_deals.deal
      from (
        select distinct on (deal->>'id', deal->>'openTime') deal
        from jsonb_array_elements(
          coalesce(existing_trade_snapshot->'history', '[]'::jsonb) || (trade_snapshot->'history')
        ) as entries(deal)
        order by deal->>'id', deal->>'openTime', (deal->>'closeTime')::bigint desc
      ) as distinct_deals
      order by (distinct_deals.deal->>'closeTime')::bigint desc
      limit 2000
    ) as recent;

    existing_trade_snapshot := existing_trade_snapshot
      || jsonb_build_object('history', merged_history);
    if incoming_trade_version >= existing_trade_version then
      existing_trade_snapshot := existing_trade_snapshot || jsonb_build_object(
        'updatedAt', incoming_trade_version,
        'positions', trade_snapshot->'positions'
      );
    end if;
    trade_snapshots := trade_snapshots || jsonb_build_object(trade_app, existing_trade_snapshot);
    next_state := next_state || jsonb_build_object('tradeSnapshots', trade_snapshots);
  end if;

  next_state := next_state || jsonb_build_object(
    'accountKind', 'demo',
    'login', p_login,
    'updatedAt', now_version
  );

  update public.demo_bridge_accounts
  set state = next_state, updated_at = now_version
  where login = p_login;

  return next_state;
end;
$$;

revoke all on function public.sync_demo_bridge_account(text, jsonb) from public, anon, authenticated;
grant execute on function public.sync_demo_bridge_account(text, jsonb) to service_role;
