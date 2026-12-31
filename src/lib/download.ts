/** Offers `content` to the browser as a file to save. */
export function downloadFile(
  name: string,
  content: BlobPart,
  type = "application/octet-stream",
): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
