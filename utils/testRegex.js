const search = 'Chhatrapati Shivaji Maharaj International Airport (BOM)';
const match = search.match(/\(([^)]+)\)$/);
console.log("Match:", match ? match[1] : 'no match');

const codeQuery = match ? match[1].trim() : search;
const nameQuery = match ? search.replace(/\([^)]+\)$/, "").trim() : search;

console.log("codeQuery:", codeQuery);
console.log("nameQuery:", nameQuery);
