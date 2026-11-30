# Siri Shortcut — Print Note

1. Create a **Get Contents of URL** action:
   - URL: `https://YOUR-SLIPNOTE-HOST/api/integrations/v1/print-note`
   - Method: `POST`
   - Headers: `Authorization: Bearer slip_…` (token from Settings → Integrations)
   - Request Body: JSON `{ "body": "Shortcut text", "title": "From Siri" }`
2. Run from a Shortcut after **Ask for Input** or a dictated phrase.

Scopes required: `print_note`.