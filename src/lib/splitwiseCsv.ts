import { utils } from './utils';
import { mathEngine } from './mathEngine';

export interface SplitwiseParseResult {
  people: string[];
  netBalances: Record<string, number>;
  currency: string;
}

export interface ImportedDebtRow {
  counterpartyName: string;
  direction: 'owed_to_me' | 'i_owe';
  amount: number;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export const splitwiseCsv = {
  parse(csvText: string): SplitwiseParseResult {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length < 2) {
      throw new Error('CSV file is empty or missing expense rows.');
    }

    const headers = parseCsvLine(lines[0]);
    const currencyIdx = headers.findIndex((h) => /^currency$/i.test(h));
    if (currencyIdx === -1 || currencyIdx >= headers.length - 1) {
      throw new Error('Invalid Splitwise CSV format: Missing Currency or member columns.');
    }

    const people = headers.slice(currencyIdx + 1).filter(Boolean);
    if (people.length < 2) {
      throw new Error('Splitwise CSV must contain at least 2 people.');
    }

    const netBalances: Record<string, number> = {};
    people.forEach((p) => (netBalances[p] = 0));
    let detectedCurrency = 'INR';

    // Check if Splitwise included a final "Total balance" summary row
    const totalRowLine = lines.slice(1).find((line) => /^[^,]*,\s*"?total balance"?/i.test(line));

    if (totalRowLine) {
      const cols = parseCsvLine(totalRowLine);
      if (cols[currencyIdx]) detectedCurrency = cols[currencyIdx];
      people.forEach((person, idx) => {
        const val = parseFloat(cols[currencyIdx + 1 + idx] || '0');
        netBalances[person] = utils.round2(isNaN(val) ? 0 : val);
      });
    } else {
      // Otherwise sum all individual expense rows
      for (let i = 1; i < lines.length; i++) {
        const cols = parseCsvLine(lines[i]);
        if (cols.length <= currencyIdx + 1) continue;
        if (cols[currencyIdx]) detectedCurrency = cols[currencyIdx];

        people.forEach((person, idx) => {
          const val = parseFloat(cols[currencyIdx + 1 + idx] || '0');
          if (!isNaN(val)) {
            netBalances[person] = utils.round2(netBalances[person] + val);
          }
        });
      }
    }

    return { people, netBalances, currency: detectedCurrency };
  },

  /**
   * Runs greedy settlement across all group members' net balances and returns
   * only the transactions involving the selected `selfName`.
   */
  extractUserDebts(netBalances: Record<string, number>, selfName: string): ImportedDebtRow[] {
    const entries = Object.entries(netBalances).map(([name, balance]) => ({
      key: name,
      name,
      balance,
    }));
    const transfers = mathEngine.minimizeBalances(entries);

    const userDebts: ImportedDebtRow[] = [];
    for (const t of transfers) {
      if (t.toName === selfName && t.fromName !== selfName) {
        userDebts.push({
          counterpartyName: t.fromName,
          direction: 'owed_to_me',
          amount: t.amount,
        });
      } else if (t.fromName === selfName && t.toName !== selfName) {
        userDebts.push({
          counterpartyName: t.toName,
          direction: 'i_owe',
          amount: t.amount,
        });
      }
    }
    return userDebts;
  },
};
