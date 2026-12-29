/** into the browser's downloads, without a question */
export function saveFile(file: File) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  // the download has its own hold on it by then
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
