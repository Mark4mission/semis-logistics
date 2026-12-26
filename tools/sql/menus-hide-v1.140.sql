-- 쓸 일 없는 메뉴 숨김 (v1.140.0, 2026-12-26, Mark) — 운영 자료 1회 반영. 다시 실행해도 결과가 같다.
-- 숨김만(삭제 아님): 자료 · 코드 · 주소는 그대로이고, 시스템 설정 › 메뉴 관리에서 숨김을 풀면 돌아온다.
--   minutes    회의록(등록 자료 0건)
--   risk       위험성 평가(준비 중 화면)
--   ref-cares  홈의 'AIRZETA CARES' 링크(화물 보안의 'CARES' 링크와 같은 주소)
-- 직전 값은 semis_store_history 에 90일 보관. v1.140.0 배포 뒤에 실행한다(대시보드의 결정사항 칸이 메뉴를 따라 숨는 판).
update public.semis_logi_store s
   set value = (select jsonb_agg(case when t.m->>'id' in ('minutes', 'risk', 'ref-cares') then t.m || '{"hidden": true}'::jsonb else t.m end order by t.ord)
                  from jsonb_array_elements(s.value) with ordinality as t(m, ord)),
       updated_at = now(), updated_by = 'sql/hide-v1140'
 where s.key = 'menus'
   and exists (select 1 from jsonb_array_elements(s.value) x where x->>'id' in ('minutes', 'risk', 'ref-cares') and x->>'hidden' is distinct from 'true');
