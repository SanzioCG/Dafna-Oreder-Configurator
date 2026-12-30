/** the panel's own "choose a file" button: the browser's raw one is hidden inside it */
export function UploadButton({
  label,
  accept,
  name,
  multiple,
  disabled,
  onFiles,
  testId,
}: {
  /** the words on the button */
  label: string;
  accept: string;
  /** what the files are, for a screen reader */
  name: string;
  multiple?: boolean;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
  testId: string;
}) {
  return (
    <label className="mgr-upload">
      <input
        type="file"
        multiple={multiple}
        accept={accept}
        disabled={disabled}
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          // the same file may be chosen again
          e.target.value = '';
        }}
        aria-label={name}
        data-testid={testId}
      />
      <span>{label}</span>
    </label>
  );
}
