"""Fixed-origin read-only snapshots. Never follow redirects or persist auth headers."""
import http.client
import json
import os
from pathlib import Path

ROUTES = {
    "Frankfurter": ("api.frankfurter.dev", "/v1/latest", "", "rates"),
    "U.S. Treasury Fiscal Data": ("api.fiscaldata.treasury.gov", "/services/api/fiscal_service/v2/accounting/od/debt_to_penny?sort=-record_date&page[size]=10", "", "data"),
    "Stripe": ("api.stripe.com", "/v1/balance_transactions?limit=100", "STRIPE_READ_KEY", "data"),
    "Airtable": ("api.airtable.com", "/v0/meta/bases", "AIRTABLE_TOKEN", "bases"),
    "Mercury": ("api.mercury.com", "/api/v1/accounts", "MERCURY_TOKEN", "accounts"),
    "QuickBooks Online": ("quickbooks.api.intuit.com", "/v3/company/{realm}/query?query=select%20%2A%20from%20Account", "QBO_TOKEN", "QueryResponse"),
    "Xero": ("api.xero.com", "/api.xro/2.0/Accounts", "XERO_TOKEN", "Accounts"),
    "Square": ("connect.squareup.com", "/v2/locations", "SQUARE_TOKEN", "locations"),
    "Gusto": ("api.gusto.com", "/v1/me", "GUSTO_TOKEN", "roles"),
    "HubSpot": ("api.hubapi.com", "/crm/v3/objects/companies?limit=100", "HUBSPOT_TOKEN", "results"),
    "Brex": ("platform.brexapis.com", "/v2/accounts/card", "BREX_TOKEN", "items"),
}


def catalog(term):
    names = json.loads(Path(__file__).with_name("catalog.json").read_text())
    return {n: ("snapshot" if n in ROUTES else "planned") for n in names if term.casefold() in n.casefold()}


def pull(name):
    import uuid
    host, path, key, field = ROUTES[name]
    headers = {"Accept": "application/json"}
    if key:
        headers["Authorization"] = "Bearer " + os.environ[key]
    if name == "Xero":
        headers["Xero-tenant-id"] = str(uuid.UUID(os.environ["XERO_TENANT"]))
    if name == "QuickBooks Online":
        realm = os.environ["QBO_REALM"]
        if not realm.isascii() or not realm.isdigit():
            raise ValueError("invalid realm")
        path = path.format(realm=realm)
    conn = http.client.HTTPSConnection(host, timeout=15)
    try:
        conn.request("GET", path, headers=headers)
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError("provider rejected request")
        raw = response.read(4194305)
        if len(raw) > 4194304:
            raise ValueError("snapshot too large")
        doc = json.loads(raw, parse_float=str)
        if not isinstance(doc, dict) or not isinstance(doc.get(field), (dict, list)):
            raise ValueError("unexpected provider response")
        return {"provider": name, "scope": "first_response", "payload": doc}
    finally:
        conn.close()
