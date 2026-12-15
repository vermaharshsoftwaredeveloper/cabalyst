// File: src/api/v1/helper/common/utils/numberToWords.helper.js

/**
 * Converts a numeric amount to Indian English Words (Rupees ... Only)
 * @param {number} amount 
 * @returns {string}
 */
export function convertNumberToWords(amount) {
  const single = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const double = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  
  const formatTenth = (n) => {
    if (n === 0) return '';
    return n < 10 ? single[n] : n < 20 ? double[n - 10] : tens[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + single[n % 10] : '');
  };
  
  if (amount === 0) return 'Rupees Zero Only';

  let rupees = Math.floor(amount);
  let words = '';

  if (rupees >= 10000000) {
    words += formatTenth(Math.floor(rupees / 10000000)) + ' Crore ';
    rupees %= 10000000;
  }
  if (rupees >= 100000) {
    words += formatTenth(Math.floor(rupees / 100000)) + ' Lakh ';
    rupees %= 100000;
  }
  if (rupees >= 1000) {
    words += formatTenth(Math.floor(rupees / 1000)) + ' Thousand ';
    rupees %= 1000;
  }
  if (rupees >= 100) {
    words += formatTenth(Math.floor(rupees / 100)) + ' Hundred ';
    rupees %= 100;
  }
  if (rupees > 0) {
    if (words !== '') words += 'and ';
    words += formatTenth(rupees);
  }

  return `Rupees ${words.trim()} Only`;
}
