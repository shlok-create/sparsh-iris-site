(() => {
  const accessByRole = {
    citizen: {
      profiles: {
        shlok: { name: "Shlok", uid: "53:C6:A1:11:76:00:01" },
        faazil: { name: "Faazil", uid: "7D:2F:FE:03" },
        kritika: { name: "Kritika", uid: "65:B0:FE:03" }
      },
      title: "Connect your card reader",
      description: "Connect the UNO R4, then scan your card. The portal recognizes the UID before the keypad PIN check."
    },
    business: {
      password: "01234567",
      title: "Business Desk",
      label: "Staff password",
      description: "Enter the demo staff password to open the Business Desk."
    },
    demo: {
      password: "01234567",
      title: "Hardware Live Demo",
      label: "Staff password",
      description: "Enter the demo staff password to open the hardware dashboard."
    }
  };
  const role = document.body.dataset.authRole;
  const isCitizen = role === "citizen";
  const access = accessByRole[role];
  const gate = document.getElementById("portalAuthGate");
  const form = isCitizen ? null : document.getElementById("portalAuthForm");
  const input = isCitizen ? null : document.getElementById("portalAuthPassword");
  const connectButton = isCitizen ? document.getElementById("portalAuthConnect") : null;
  const disconnectButton = isCitizen ? document.getElementById("portalAuthDisconnect") : null;
  const scanStatus = document.getElementById("portalAuthScanStatus");
  const recognizedPanel = document.getElementById("portalAuthRecognized");
  const recognizedName = document.getElementById("portalAuthRecognizedName");
  const recognizedUid = document.getElementById("portalAuthRecognizedUid");
  const pageProfileSelect = isCitizen ? document.getElementById("profileSelect") : null;
  const error = isCitizen ? null : document.getElementById("portalAuthError");
  const nav = document.querySelector(".top-links, .top-actions");

  if (!access || !gate ||
      (isCitizen && (!connectButton || !disconnectButton || !scanStatus ||
        !recognizedPanel || !recognizedName || !recognizedUid || !pageProfileSelect)) ||
      (!isCitizen && (!form || !input || !error))) {
    throw new Error("Portal password gate is missing its role or required elements.");
  }

  let recognizedProfileId = "";
  let serialPort = null;
  let serialReader = null;
  let readTask = null;
  document.getElementById("portalAuthTitle").textContent = access.title;
  document.getElementById("portalAuthDescription").textContent = access.description;
  if (!isCitizen) {
    document.getElementById("portalAuthLabel").textContent = access.label;
  }

  let unlocked = false;
  const lockButton = document.createElement("button");
  lockButton.className = "auth-lock-control";
  lockButton.type = "button";
  lockButton.textContent = "Lock";
  lockButton.setAttribute("aria-label", "Lock this demo page");
  lockButton.hidden = true;
  nav?.append(lockButton);

  function lockPage(message) {
    unlocked = false;
    recognizedProfileId = "";
    document.body.classList.add("auth-locked");
    gate.hidden = false;
    lockButton.hidden = true;
    if (pageProfileSelect) pageProfileSelect.disabled = false;
    if (isCitizen) {
      recognizedPanel.hidden = true;
      scanStatus.textContent = message || (serialPort
        ? "UNO connected. Scan your card."
        : "Board not connected. Connect it, then scan your card.");
    } else {
      input.value = "";
      error.hidden = true;
      input.focus();
    }
  }

  function unlockPage() {
    if (pageProfileSelect) {
      pageProfileSelect.value = recognizedProfileId;
      pageProfileSelect.dispatchEvent(new Event("change", { bubbles: true }));
      pageProfileSelect.disabled = true;
    }
    unlocked = true;
    document.body.classList.remove("auth-locked");
    gate.hidden = true;
    lockButton.hidden = false;
    if (!isCitizen) {
      input.value = "";
      error.hidden = true;
    }
  }

  function profileForUid(uid) {
    const normalizedUid = uid.toUpperCase().replace(/[^0-9A-F]/g, "");
    return Object.entries(access.profiles).find(([, profile]) =>
      profile.uid.toUpperCase().replace(/[^0-9A-F]/g, "") === normalizedUid
    ) || null;
  }

  function recognizeCardUid(uid) {
    lockPage();
    const match = profileForUid(uid);
    if (!match) {
      scanStatus.textContent = "Unrecognized card UID: " + uid;
      return;
    }

    recognizedProfileId = match[0];
    recognizedName.textContent = match[1].name;
    recognizedUid.textContent = uid;
    recognizedPanel.hidden = false;
    scanStatus.textContent = "Card recognized. Enter the PIN on the UNO keypad.";
  }

  function handleCitizenSerialLine(line) {
    const message = line.trim();
    if (!message) return;

    if (message.startsWith("CARD_UID:")) {
      recognizeCardUid(message.slice("CARD_UID:".length).trim());
    } else if (message.startsWith("CARD_UNKNOWN:")) {
      lockPage("Unrecognized card UID: " + message.slice("CARD_UNKNOWN:".length).trim());
    } else if (message.startsWith("CARD_DEACTIVATED:")) {
      const uid = message.slice("CARD_DEACTIVATED:".length).trim();
      lockPage();
      const match = profileForUid(uid);
      if (match) {
        recognizedName.textContent = match[1].name;
        recognizedUid.textContent = uid;
        recognizedPanel.hidden = false;
        scanStatus.textContent = "Card recognized, but it is marked lost. Access denied.";
      } else {
        scanStatus.textContent = "This card is marked lost. Access denied.";
      }
    } else if (message === "AUTH:OK" && recognizedProfileId) {
      unlockPage();
    } else if (message === "AUTH:FAIL" && recognizedProfileId) {
      scanStatus.textContent = "Incorrect PIN. Try again on the UNO keypad.";
    } else if (message === "AUTH:LOCKOUT" && recognizedProfileId) {
      scanStatus.textContent = "Too many incorrect attempts. The keypad is locked for 30 seconds.";
    } else if (message === "AUTH:LOCKOUT_END" && recognizedProfileId) {
      scanStatus.textContent = "Lockout ended. Try your PIN on the keypad again.";
    } else if (message === "CARD_REMOVED" || message === "LOCKED") {
      lockPage(serialPort
        ? "Card removed or session ended. Scan your card again."
        : "Board not connected. Connect it, then scan your card.");
    }
  }

  async function readSerial(port) {
    const decoder = new TextDecoder();
    let buffer = "";
    let disconnectMessage = "The UNO R4 serial connection closed.";
    try {
      while (port.readable && serialPort === port) {
        const reader = port.readable.getReader();
        serialReader = reader;
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop();
            lines.forEach(handleCitizenSerialLine);
          }
        } finally {
          reader.releaseLock();
          if (serialReader === reader) serialReader = null;
        }
      }
    } catch (error) {
      if (serialPort === port) {
        disconnectMessage = "Serial connection lost: " + error.message;
      }
    } finally {
      if (serialPort === port) {
        serialPort = null;
        connectButton.disabled = false;
        connectButton.textContent = "Connect UNO R4";
        disconnectButton.hidden = true;
        lockPage(disconnectMessage);
      }
    }
  }

  async function connectToBoard() {
    if (!("serial" in navigator)) {
      scanStatus.textContent = "USB serial is unavailable. Use Chrome or Edge on this HTTPS page or localhost.";
      return;
    }
    connectButton.disabled = true;
    scanStatus.textContent = "Choose the UNO R4 serial port.";
    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: 115200 });
      serialPort = port;
      connectButton.textContent = "UNO R4 connected";
      disconnectButton.hidden = false;
      scanStatus.textContent = "UNO R4 connected. Scan your card.";
      readTask = readSerial(port);
    } catch (error) {
      connectButton.disabled = false;
      if (error.name === "NotFoundError") {
        scanStatus.textContent = "No serial port selected.";
      } else {
        scanStatus.textContent = "Could not connect to UNO R4: " + error.message;
      }
    }
  }

  async function disconnectBoard() {
    const port = serialPort;
    if (!port) return;

    let disconnectMessage = "UNO R4 disconnected. Connect it, then scan your card.";
    connectButton.disabled = true;
    disconnectButton.disabled = true;
    serialPort = null;
    if (serialReader) {
      try {
        await serialReader.cancel();
      } catch (error) {
        disconnectMessage = "Could not stop serial reader: " + error.message;
      }
    }
    if (readTask) await readTask;
    try {
      await port.close();
    } catch (error) {
      disconnectMessage = "Could not close serial port: " + error.message;
    }
    readTask = null;
    connectButton.disabled = false;
    connectButton.textContent = "Connect UNO R4";
    disconnectButton.disabled = false;
    disconnectButton.hidden = true;
    lockPage(disconnectMessage);
  }

  if (isCitizen) {
    connectButton.addEventListener("click", connectToBoard);
    disconnectButton.addEventListener("click", disconnectBoard);
  } else {
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (input.value !== access.password) {
        error.textContent = "Incorrect password. Try again.";
        error.hidden = false;
        input.select();
        return;
      }
      unlockPage();
    });
  }

  lockButton.addEventListener("click", lockPage);
  window.addEventListener("pageshow", event => {
    if (event.persisted && unlocked) lockPage();
  });

  lockPage();
})();
