-- The refusals and notes of the ops functions in one formal register, as the
-- site and the commands are written. No table, no right and no rule changes.
--
--   ops.* (function bodies only) → answers of the site, the aiku command and MCP
--
-- Each function is replaced in place with its own definition, its Korean phrases
-- exchanged by the list below, so owners and grants stay. Who may call them is as
-- before: aiku_agent, for a member whose rights each function checks.

do $migration$
declare
  phrases constant text[][] := array[
    ['누구에게 할지 알려 주세요', '대상을 지정해 주세요'],
    ['무엇을 바꿀지 알려 주세요', '변경할 항목을 지정해 주세요'],
    ['지금까지의 변경은 모두 바뀐 상태 그대로 남고, 다시는 되돌릴 수 없습니다', '현재까지의 변경 내용은 유지되며, 삭제된 기록은 되돌릴 수 없습니다'],
    ['먼저 root에서 빼야 합니다', '먼저 roots_transfer로 루트 권한을 이전해야 합니다'],
    ['그대로 있고, 활동 점수로 세지 않을 뿐입니다', '유지되며, 활동 점수 집계에서만 제외됩니다'],
    ['활동 점수를 세지 않습니다', '활동 점수를 집계하지 않습니다'],
    ['점수를 세는 시즌', '점수를 집계하는 시즌'],
    ['빼고 다시 해 주세요', '제외한 후 다시 실행해 주세요'],
    ['빼고 다시 실행해 주세요', '제외한 후 다시 실행해 주세요'],
    ['([을를]) 빼 주세요', '\1 제외해 주세요'],
    ['골라 주세요', '선택해 주세요'],
    ['적어 주세요', '입력해 주세요'],
    ['넣어 주세요', '입력해 주세요'],
    ['알려 주세요', '지정해 주세요'],
    ['올려 주세요', '업로드해 주세요'],
    ['올릴 수 있습니다', '업로드할 수 있습니다'],
    ['바꿔 주세요', '변경해 주세요'],
    ['부탁해 주세요', '요청해 주세요'],
    ['([을를로만]|이상|함께) 주세요', '\1 지정해 주세요'],
    ['처럼 주세요', ' 형식으로 지정해 주세요'],
    ['처럼 입력해 주세요', ' 형식으로 입력해 주세요'],
    ['고치려면', '수정하려면'],
    ['고칠 것이', '수정할 항목이'],
    ['지우려면', '삭제하려면'],
    ['지울 ', '삭제할 '],
    ['지워 주세요', '삭제해 주세요'],
    ['함께 지워집니다', '함께 삭제됩니다'],
    ['함께 지워지고', '함께 삭제되고'],
    ['때 지워지므로', '때 삭제되므로'],
    ['한꺼번에 지우지는', '한꺼번에 삭제하지는'],
    ['로 지우고', '로 삭제하고'],
    ['바꿀 값', '변경할 값'],
    ['바꿀 것', '변경할 항목'],
    ['(^|[^맞])바꿀 수', '\1변경할 수'],
    ['바꾸려면', '변경하려면'],
    ['([을를]) 쓰세요', '\1 사용해 주세요'],
    ['guests에 넣으세요', 'guests에 입력해 주세요'],
    ['''없는 ', '''존재하지 않는 ']];
  f record;
  definition text;
  worded text;
  i integer;
begin
  for f in
    select p.oid from pg_proc p
    where p.pronamespace = 'ops'::regnamespace and p.prokind = 'f' and p.prosrc ~ '[가-힣]'
  loop
    definition := pg_get_functiondef(f.oid);
    worded := definition;
    for i in 1 .. array_length(phrases, 1) loop
      worded := regexp_replace(worded, phrases[i][1], phrases[i][2], 'g');
    end loop;
    if worded <> definition then
      execute worded;
    end if;
  end loop;
end;
$migration$;
