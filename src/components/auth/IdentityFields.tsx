import { SelectField, TextField } from "@/components/ui/fields";

/** What shows which roster member someone is: name, the generation joined in and the student ID. */
export function IdentityFields({ generations }: { generations: string[] }) {
  return (
    <>
      <TextField label="이름" name="name" autoComplete="name" required maxLength={60} />
      <SelectField label="가입 기수" name="generation" required defaultValue="">
        <option value="" disabled>
          AIKU에 가입한 기수를 선택하세요
        </option>
        {generations.map((generation) => (
          <option key={generation} value={generation}>
            {generation}
          </option>
        ))}
      </SelectField>
      <TextField
        label="학번"
        name="studentId"
        inputMode="numeric"
        pattern="\d{10}"
        maxLength={10}
        placeholder="10자리 숫자"
        autoComplete="off"
        required
      />
    </>
  );
}
