# CourseLens MCP Bridge (Phase 4)

Local read-only bridge between the CourseLens Chrome extension and MCP clients
(Claude Desktop, Claude Code, OpenCode, etc.). Exposes four tools:

- `list_courses` — list all crawled courses
- `get_page` — get a specific crawled page's content
- `get_assignment_criteria` — get assignment criteria (Pass/Merit/Distinction)
- `search_course` — search course content by keyword

## Architecture

```
MCP Client (Claude Desktop, etc.)
        ↕ stdio (MCP protocol)
MCP Server (server.js)
        ↕ localhost TCP (127.0.0.1:18765)
MCP Native Host (host.py)
        ↕ Chrome native messaging
CourseLens Extension (service worker)
        ↕ chrome.storage.local (crawled course data)
```

All communication is local. No cookies, no credentials, no data leaves the machine.
Read-only by default: MCP tools can only read data the student has already crawled.

## Install

1. Load the CourseLens extension (`chrome://extensions` → Load unpacked → `extension/`).
2. Copy the extension ID from its card.
3. Run the installer for your OS:

   **Windows:**
   ```powershell
   powershell -ExecutionPolicy Bypass -File mcp-server/install.ps1 -ExtensionId <id>
   ```

   **macOS / Linux:**
   ```sh
   ./mcp-server/install.sh <id>
   ```

4. In the CourseLens extension, open **Options** and click **Enable MCP Bridge** to approve pairing.
5. Configure your MCP client to run: `node <path-to-repo>/mcp-server/server.js`

## MCP Client Configuration

### Claude Desktop

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "courselens": {
      "command": "node",
      "args": ["/full/path/to/courselens/mcp-server/server.js"]
    }
  }
}
```

### Claude Code

```bash
claude mcp add courselens node /full/path/to/courselens/mcp-server/server.js
```

### OpenCode

Add to your OpenCode MCP config:

```json
{
  "courselens": {
    "command": "node",
    "args": ["/full/path/to/courselens/mcp-server/server.js"]
  }
}
```

## Tools

### list_courses
Lists all crawled courses stored in the extension.

### get_page
Get a specific page by course ID and page index or source URL.

### get_assignment_criteria
Get assignment pages (with deadlines) for a course — useful for Pass/Merit/Distinction mapping.

### search_course
Search course content by keyword across all crawled pages.

## Uninstall

**Windows:** `powershell -ExecutionPolicy Bypass -File mcp-server/uninstall.ps1`
**macOS/Linux:** `./mcp-server/uninstall.sh`

Then remove the extension at `chrome://extensions`.