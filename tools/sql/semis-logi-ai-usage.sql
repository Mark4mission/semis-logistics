/* ═══════════════════════════════════════════════════════
   H:drive — AI 호출 사용량(하루 · 기능 · 모델별 토큰 수)
   - 대화 · 문서 내용은 저장하지 않는다. 호출 수와 토큰 수만 센다(비용 추정 · 자체 구축 재검토 판단용).
   - Edge Function(semis-logi-files desk-read · edu-read, semis-logi-learn sum, semis-logi-argo)이
     Claude 응답을 받을 때마다 public.semis_logi_ai_meter() 를 서비스 권한으로 부른다.
   - 보기: select * from semis_logi_private.ai_usage order by day desc;  (SQL · 서비스 권한만 — 화면 RPC 없음)
   - 실제 적용은 마이그레이션 semis_logi_ai_usage. 이 파일이 원본이다.
   ═══════════════════════════════════════════════════════ */

create table if not exists semis_logi_private.ai_usage (
  day        date not null,               -- 한국 시각 날짜(argo_day)
  fn         text not null,               -- desk-read · edu-read · sum · argo
  model      text not null,
  calls      int not null default 0,
  tok_in     bigint not null default 0,   -- 캐시 밖 입력
  tok_cw     bigint not null default 0,   -- 캐시 쓰기
  tok_cr     bigint not null default 0,   -- 캐시 읽기
  tok_out    bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (day, fn, model)
);
alter table semis_logi_private.ai_usage enable row level security;
revoke all on semis_logi_private.ai_usage from public, anon, authenticated;

create or replace function public.semis_logi_ai_meter(p_fn text, p_model text, p_in bigint, p_cw bigint, p_cr bigint, p_out bigint)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if coalesce(p_fn, '') !~ '^[a-z][a-z-]{1,19}$' or coalesce(p_model, '') !~ '^[a-z0-9][a-z0-9.-]{2,59}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  insert into semis_logi_private.ai_usage as u (day, fn, model, calls, tok_in, tok_cw, tok_cr, tok_out)
  values (semis_logi_private.argo_day(), p_fn, p_model, 1,
          least(greatest(coalesce(p_in, 0), 0), 2000000), least(greatest(coalesce(p_cw, 0), 0), 2000000),
          least(greatest(coalesce(p_cr, 0), 0), 2000000), least(greatest(coalesce(p_out, 0), 0), 200000))
  on conflict (day, fn, model) do update
     set calls = u.calls + 1, tok_in = u.tok_in + excluded.tok_in, tok_cw = u.tok_cw + excluded.tok_cw,
         tok_cr = u.tok_cr + excluded.tok_cr, tok_out = u.tok_out + excluded.tok_out, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.semis_logi_ai_meter(text, text, bigint, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.semis_logi_ai_meter(text, text, bigint, bigint, bigint, bigint) to service_role;
