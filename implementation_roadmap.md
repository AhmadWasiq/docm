# n8n Feature Replication Roadmap

This document outlines the steps to understand and replicate key features of the n8n editor and specific nodes (Gmail, WhatsApp) for the docm_mvp project.

**Goal:** Implement a drag-and-drop workflow builder with node configuration, focusing initially on Gmail and WhatsApp nodes, leveraging insights from the n8n codebase.

**Phase 1: Understanding the n8n Editor UI (`n8n-master/packages/frontend/editor-ui/src`)**

1.  **Canvas Core:**
    *   Identify the main component responsible for rendering the workflow canvas (likely within `views/` or `App.vue`).
    *   Analyze how nodes are rendered on the canvas.
    *   Investigate the drag-and-drop mechanism for nodes.
    *   Understand how connections between nodes are drawn and managed.
    *   *Files to examine:* `App.vue`, `main.ts`, potentially components within `views/` or `components/`.
2.  **Node Configuration Panel:**
    *   Locate the component(s) responsible for displaying the configuration panel when a node is selected.
    *   Analyze how the panel structure is generated based on the selected node's properties.
    *   Understand how user input in the panel is handled and saved.
    *   *Files to examine:* Components related to node settings or parameters (might need searching).
3.  **State Management:**
    *   Identify the state management solution used (e.g., Vuex, Pinia, or custom) and how workflow state (nodes, connections, configurations) is stored and updated.
    *   *Files to examine:* Store-related files or state management setup in `main.ts` or dedicated store directories.

**Phase 2: Understanding n8n Node Structure (`n8n-master/packages/nodes-base/nodes/`)**

1.  **Node Definition:**
    *   Analyze the structure of a node's definition file (`*.node.ts`). Focus on `WhatsApp.node.ts` (since `Gmail/` was empty, we might need to search for its implementation elsewhere or use WhatsApp as the primary example).
    *   Identify key properties: node name, description, inputs, outputs, parameters (credentials, operation, resources, fields).
    *   Understand the `execute` method and how it interacts with backend logic or APIs.
2.  **Node Description/Parameters:**
    *   Analyze the corresponding `*Description.ts` or `*.node.json` files (e.g., `MessagesDescription.ts` for WhatsApp).
    *   Understand how these files define the UI elements (fields, dropdowns, etc.) for the node's configuration panel.
3.  **Credentials:**
    *   Investigate how credentials are defined and handled for nodes requiring authentication (e.g., OAuth2 for Gmail, API keys for WhatsApp). Look for credential definition files or related utilities.
4.  **Backend Interaction (Supabase):**
    *   Determine how n8n nodes typically interact with backend services or APIs.
    *   Plan how our implementation will interact with Supabase for node execution logic and data storage, adapting the n8n patterns.

**Phase 3: Implementation in docm_mvp**

1.  **Canvas Setup:**
    *   Choose a suitable library (e.g., react-flow, d3, or custom) for the drag-and-drop canvas.
    *   Implement basic node rendering and dragging based on Phase 1 analysis.
    *   Implement connection drawing and management.
2.  **Node Configuration UI:**
    *   Develop a dynamic panel component that renders configuration options based on a node's definition.
    *   Implement state handling for node configurations.
3.  **WhatsApp Node Implementation:**
    *   Define the node structure (properties, parameters) based on `WhatsApp.node.ts` and `MessagesDescription.ts`.
    *   Implement the frontend configuration panel for WhatsApp operations.
    *   Develop the backend logic (using Supabase functions or similar) to execute WhatsApp actions based on node configuration.
4.  **Gmail Node Implementation:**
    *   *Requires locating the Gmail node source first.* Search the n8n codebase for `Gmail.node.ts` or similar.
    *   Repeat step 3 for the Gmail node, including handling OAuth2 authentication with Supabase.
5.  **Integration & Refinement:**
    *   Integrate the canvas, configuration panel, and node logic.
    *   Refine the UI/UX based on n8n's patterns.
    *   Ensure seamless interaction with Supabase backend.

---

**Next Step:** Start Phase 1, Step 1: Analyze the n8n Editor UI Canvas Core. Read `n8n-master/packages/frontend/editor-ui/src/App.vue`. 