/* H:drive — 미주행 재보안검색 권한표(semis-logi-security.sql 의 같은 줄과 맞춘다).
   usRescreen : 읽기 2(화물보안 대시보드 · 홈 '오늘') · 쓰기 3 — 엑셀 반영(아르고 file_import · 접수 카운터)을 안전보안파트 이상이 쓰게.
   화면 직접 입력 · 출발지 관리 · 메뉴는 화면에서 시스템관리자만(js/usrescreen.js WRITE_RANK 4). 마이그레이션 semis_logi_usrescreen_import
   운영 적용은 이 파일 전체를 다시 넣어도 된다(on conflict 로 같은 값). 되돌리기 = 3 을 4 로 바꿔 다시 넣는다. */

insert into semis_logi_private.key_acl(key, read_rank, write_rank) values ('usRescreen',2,3)
on conflict (key) do update set read_rank = excluded.read_rank, write_rank = excluded.write_rank;
