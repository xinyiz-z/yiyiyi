from __future__ import annotations

import json
import tempfile
import urllib.request
import zipfile
from collections import defaultdict
from datetime import datetime
from pathlib import Path

try:
    from openpyxl import load_workbook
except ImportError as exc:
    raise SystemExit('Install the data preparation dependency with: python -m pip install -r requirements-data.txt') from exc

ROOT = Path(__file__).resolve().parents[1]
SOURCE_DIR = ROOT / 'data' / 'source'
ARCHIVE = SOURCE_DIR / 'online-retail.zip'
OUTPUT = ROOT / 'data' / 'retail-analytics.json'
SOURCE_URL = 'https://archive.ics.uci.edu/static/public/352/online+retail.zip'
PAGE_URL = 'https://archive.ics.uci.edu/dataset/352/online+retail'
DOI = '10.24432/C5BW33'


def new_metrics():
    return {
        'transactions': 0,
        'salesGbp': 0.0,
        'netRevenueGbp': 0.0,
        'refundsGbp': 0.0,
        'unitsSold': 0,
        'returnUnits': 0,
        '_orders': set(),
    }


def clean_metrics(value):
    return {
        'transactions': value['transactions'],
        'orders': len(value['_orders']),
        'salesGbp': round(value['salesGbp'], 2),
        'netRevenueGbp': round(value['netRevenueGbp'], 2),
        'refundsGbp': round(value['refundsGbp'], 2),
        'unitsSold': value['unitsSold'],
        'returnUnits': value['returnUnits'],
    }


def main():
    SOURCE_DIR.mkdir(parents=True, exist_ok=True)
    if not ARCHIVE.exists():
        print('Downloading the UCI Online Retail archive...')
        urllib.request.urlretrieve(SOURCE_URL, ARCHIVE)

    with tempfile.TemporaryDirectory(prefix='harness-retail-') as temporary:
        with zipfile.ZipFile(ARCHIVE) as archive:
            member = next(name for name in archive.namelist() if name.lower().endswith('.xlsx'))
            workbook_path = Path(archive.extract(member, temporary))

        workbook = load_workbook(workbook_path, read_only=True, data_only=True)
        sheet = workbook.active
        headers = next(sheet.iter_rows(values_only=True))
        columns = {name: index for index, name in enumerate(headers)}
        required = {'InvoiceNo', 'StockCode', 'Description', 'Quantity', 'InvoiceDate', 'UnitPrice', 'CustomerID', 'Country'}
        missing = required.difference(columns)
        if missing:
            raise ValueError('The UCI workbook is missing required columns: ' + ', '.join(sorted(missing)))

        overall = new_metrics()
        countries = defaultdict(new_metrics)
        products = {}
        monthly = defaultdict(new_metrics)
        country_monthly = defaultdict(new_metrics)
        customers = set()
        cancelled_invoices = set()
        invalid_rows = 0
        first_date = None
        last_date = None
        row_count = 0

        for row in sheet.iter_rows(min_row=2, values_only=True):
            row_count += 1
            invoice = str(row[columns['InvoiceNo']] or '').strip()
            stock_code = str(row[columns['StockCode']] or '').strip()
            description = str(row[columns['Description']] or '').strip()
            country = str(row[columns['Country']] or 'Unknown').strip() or 'Unknown'
            quantity = row[columns['Quantity']]
            unit_price = row[columns['UnitPrice']]
            invoice_date = row[columns['InvoiceDate']]
            customer_id = row[columns['CustomerID']]

            try:
                quantity = int(quantity)
                unit_price = float(unit_price)
                if not invoice or not stock_code or unit_price < 0:
                    raise ValueError('invalid transaction')
            except (TypeError, ValueError):
                invalid_rows += 1
                continue

            cancelled = invoice.upper().startswith('C')
            line_value = quantity * unit_price
            net_value = -abs(line_value) if cancelled else line_value
            is_sale = not cancelled and quantity > 0
            sale_value = max(line_value, 0.0) if is_sale else 0.0
            refund_value = abs(line_value) if cancelled or quantity < 0 else 0.0
            units = quantity if is_sale else 0
            return_units = abs(quantity) if cancelled or quantity < 0 else 0
            month = invoice_date.strftime('%Y-%m') if isinstance(invoice_date, datetime) else None

            if isinstance(invoice_date, datetime):
                first_date = invoice_date if first_date is None else min(first_date, invoice_date)
                last_date = invoice_date if last_date is None else max(last_date, invoice_date)

            targets = [overall, countries[country]]
            if month:
                targets.extend([monthly[month], country_monthly[(country, month)]])
            product = products.setdefault(stock_code, {
                'stockCode': stock_code,
                'description': description,
                **new_metrics(),
            })
            targets.append(product)

            for target in targets:
                target['transactions'] += 1
                target['salesGbp'] += sale_value
                target['netRevenueGbp'] += net_value
                target['refundsGbp'] += refund_value
                target['unitsSold'] += units
                target['returnUnits'] += return_units
                if is_sale:
                    target['_orders'].add(invoice)

            if customer_id is not None and not cancelled:
                customers.add(str(customer_id))
            if cancelled:
                cancelled_invoices.add(invoice)

        workbook.close()

    summary = clean_metrics(overall)
    summary.update({
        'rows': row_count,
        'customers': len(customers),
        'countries': len(countries),
        'products': len(products),
        'cancelledInvoices': len(cancelled_invoices),
        'averageOrderValueGbp': round(overall['salesGbp'] / len(overall['_orders']), 2) if overall['_orders'] else 0,
        'refundRatePercent': round(overall['refundsGbp'] / overall['salesGbp'] * 100, 2) if overall['salesGbp'] else 0,
    })

    country_rows = [
        {'country': country, **clean_metrics(metrics)}
        for country, metrics in countries.items()
    ]
    country_rows.sort(key=lambda item: item['salesGbp'], reverse=True)

    product_rows = [
        {key: value for key, value in product.items() if not key.startswith('_') and key != 'transactions'}
        | {'transactions': product['transactions'], 'orders': len(product['_orders']),
           'salesGbp': round(product['salesGbp'], 2), 'netRevenueGbp': round(product['netRevenueGbp'], 2),
           'refundsGbp': round(product['refundsGbp'], 2), 'unitsSold': product['unitsSold'],
           'returnUnits': product['returnUnits']}
        for product in products.values()
    ]
    product_rows.sort(key=lambda item: item['salesGbp'], reverse=True)

    monthly_rows = [
        {'month': month, **clean_metrics(metrics)}
        for month, metrics in sorted(monthly.items())
    ]
    country_month_rows = [
        {'country': country, 'month': month, **clean_metrics(metrics)}
        for (country, month), metrics in sorted(country_monthly.items())
    ]

    data = {
        'metadata': {
            'dataset': 'UCI Online Retail',
            'doi': DOI,
            'sourcePage': PAGE_URL,
            'sourceArchive': SOURCE_URL,
            'license': 'CC BY 4.0',
            'currency': 'GBP',
            'periodStart': first_date.isoformat(sep=' ') if first_date else None,
            'periodEnd': last_date.isoformat(sep=' ') if last_date else None,
            'sourceRows': row_count,
            'invalidRowsSkipped': invalid_rows,
            'transformation': 'Aggregated the UCI workbook by month, country and stock code. Customer identifiers and transaction-level rows are not included in this output.',
            'definitions': {
                'salesGbp': 'Positive line value for non-cancelled invoices with positive quantity.',
                'netRevenueGbp': 'Signed line value across all rows; cancellation invoices are treated as negative.',
                'refundsGbp': 'Absolute value of negative-quantity lines and cancellation-invoice lines.',
                'orders': 'Distinct non-cancelled invoice numbers with positive quantity.',
            },
        },
        'summary': summary,
        'monthly': monthly_rows,
        'countries': country_rows,
        'products': product_rows,
        'countryMonthly': country_month_rows,
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(json.dumps({
        'output': str(OUTPUT),
        'rows': row_count,
        'invalidRowsSkipped': invalid_rows,
        'countries': len(country_rows),
        'products': len(product_rows),
        'periodStart': data['metadata']['periodStart'],
        'periodEnd': data['metadata']['periodEnd'],
        'summary': summary,
    }, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()