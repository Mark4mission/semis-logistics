-- 변경 이력(public.semis_store_history) 90일 자동 정리 — 2026-12-26 운영 적용(Mark 승인)
-- SeMIS v2 와 H:drive 가 함께 쓰는 표다. 정리 함수 semis_store_history_prune() 는 2026-09 부터 있었지만 예약이 없어 돌지 않았다.
-- 매일 00:15 KST(15:15 UTC). 같은 이름으로 다시 실행하면 예약이 바뀔 뿐 겹치지 않는다. 끄기: select cron.unschedule('semis-store-history-prune');
select cron.schedule('semis-store-history-prune', '15 15 * * *', 'select public.semis_store_history_prune()');
