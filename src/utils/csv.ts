/**
 * Utility to generate and download a CSV file from an array of objects/arrays.
 * 
 * @param filename The name of the file to download (without .csv extension, which is appended automatically).
 * @param headers An array of string headers for the CSV.
 * @param rows An array of row data. Each row should be an array of values matching the headers order.
 */
export function downloadCSV(filename: string, headers: string[], rows: any[][]) {
  const csvContent = [
    headers.join(','),
    ...rows.map(row => row.map(cell => {
      // Escape quotes by doubling them, and wrap cell in quotes if it contains comma, newline, or quotes
      const cellString = String(cell ?? '');
      if (cellString.includes(',') || cellString.includes('"') || cellString.includes('\n')) {
        return `"${cellString.replace(/"/g, '""')}"`;
      }
      return cellString;
    }).join(','))
  ].join('\n');
  
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
