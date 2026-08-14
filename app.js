/**
 * ==========================================================================
 * 256KB.XYZ — Single Page Digital Business Card (256KB)
 * Real Scannable QR Code Engine (100% Phone Camera Compatible)
 * Ultra High-Density 3D Point-Cloud Cube (+3,750 Pure Points)
 * Fully Translucent Homogeneous Glass Design · Real-Time Lanyard API
 * Zero Emoji · 100% Compatible GitHub Pages
 * ==========================================================================
 */

// Official Configuration
const CONFIG = {
  name: "256KB",
  company: "256KB",
  domain: "256KB.XYZ",
  handle: "@256kb · 256KB.XYZ",
  bio: "Digital creator, developer & designer. Welcome to the official business card.",
  
  // Discord Lanyard ID
  discordId: "981216568165957702",
  discordTag: "prolite_n157",
  avatarUrl: "https://cdn.discordapp.com/avatars/981216568165957702/638f2637b073e7957a2174ee80c4cae8.png?size=256",

  // Official Links
  discordUrl: "https://discord.com",
  spotifyUrl: "https://open.spotify.com/user/31yfdez5qie6wpaflcrmz4zzfffm",
  officialUrl: "https://256kb.xyz",
  githubUrl: "https://github.com/256-kb",
  steamUrl: "https://steamcommunity.com/profiles/76561199837241188/",
  email: "256KB@256KB.xyz"
};

// --- 1. Background: Ultra High-Density 3D Cube (+3,750 Points) ---
function init3DCubeCanvas() {
  const canvas = document.getElementById('ambient-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  let width, height;
  let points = [];
  let cubeHalfSize;

  let angleX = 0.45;
  let angleY = 0.55;
  let angleZ = 0.25;
  const speedX = 0.0028;
  const speedY = 0.0042;
  const speedZ = 0.0020;

  function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
    cubeHalfSize = Math.max(width, height) * 0.44;
    buildCube();
  }
  // 20x20 grid per face = 400 points * 6 faces = 2,400 clean, balanced points
  function buildCube() {
    points = [];
    const GRID_DIM = 20;
    const s = cubeHalfSize;
    const step = (s * 2) / (GRID_DIM - 1);

    const faceDefs = [
      { u: 'x', v: 'y', constAxis: 'z', constVal: s },   // Front
      { u: 'x', v: 'y', constAxis: 'z', constVal: -s },  // Back
      { u: 'x', v: 'z', constAxis: 'y', constVal: -s },  // Top
      { u: 'x', v: 'z', constAxis: 'y', constVal: s },   // Bottom
      { u: 'z', v: 'y', constAxis: 'x', constVal: s },   // Right
      { u: 'z', v: 'y', constAxis: 'x', constVal: -s }   // Left
    ];

    faceDefs.forEach((face) => {
      for (let i = 0; i < GRID_DIM; i++) {
        for (let j = 0; j < GRID_DIM; j++) {
          const valU = -s + i * step;
          const valV = -s + j * step;

          const p = { origX: 0, origY: 0, origZ: 0, x: 0, y: 0, z: 0, projX: 0, projY: 0, scale: 0 };
          p['orig' + face.u.toUpperCase()] = valU;
          p['orig' + face.v.toUpperCase()] = valV;
          p['orig' + face.constAxis.toUpperCase()] = face.constVal;

          points.push(p);
        }
      }
    });
  }

  resize();
  window.addEventListener('resize', resize);

  function render() {
    ctx.clearRect(0, 0, width, height);

    angleX += speedX;
    angleY += speedY;
    angleZ += speedZ;

    const cosX = Math.cos(angleX), sinX = Math.sin(angleX);
    const cosY = Math.cos(angleY), sinY = Math.sin(angleY);
    const cosZ = Math.cos(angleZ), sinZ = Math.sin(angleZ);

    const fov = 520;
    const centerX = width / 2;
    const centerY = height / 2;

    const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
    const isLight = currentTheme === 'light';
    const dotBaseColor = isLight ? '0, 0, 0' : '255, 255, 255';

    for (let i = 0; i < points.length; i++) {
      const p = points[i];

      let y1 = p.origY * cosX - p.origZ * sinX;
      let z1 = p.origZ * cosX + p.origY * sinX;
      let x1 = p.origX;

      let x2 = x1 * cosY + z1 * sinY;
      let z2 = -x1 * sinY + z1 * cosY;
      let y2 = y1;

      let x3 = x2 * cosZ - y2 * sinZ;
      let y3 = y2 * cosZ + x2 * sinZ;
      let z3 = z2;

      p.x = x3;
      p.y = y3;
      p.z = z3;

      p.scale = fov / (fov + z3 + cubeHalfSize * 1.35);
      p.projX = p.x * p.scale + centerX;
      p.projY = p.y * p.scale + centerY;

      const depthRatio = (p.z + cubeHalfSize * 1.5) / (cubeHalfSize * 3);
      const alpha = Math.max(0.10, depthRatio * 0.90);
      const dotSize = Math.max(0.75, p.scale * 1.4);

      ctx.beginPath();
      ctx.arc(p.projX, p.projY, dotSize, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${dotBaseColor}, ${alpha})`;
      ctx.fill();
    }

    requestAnimationFrame(render);
  }

  render();
}

// --- 2. Live Discord Presence via Lanyard API ---
function initLanyardPresence() {
  const discordId = CONFIG.discordId;

  async function fetchPresence() {
    try {
      const res = await fetch(`https://api.lanyard.rest/v1/users/${discordId}`);
      if (!res.ok) return;
      const json = await res.json();
      if (!json.success || !json.data) return;

      updateDiscordUI(json.data);
    } catch (e) {}
  }

  function connectWebSocket() {
    try {
      const ws = new WebSocket('wss://api.lanyard.rest/socket');
      let heartbeatInterval;

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);

        if (data.op === 1) {
          heartbeatInterval = setInterval(() => {
            ws.send(JSON.stringify({ op: 3 }));
          }, data.d.heartbeat_interval);

          ws.send(JSON.stringify({
            op: 2,
            d: { subscribe_to_id: discordId }
          }));
        }

        if (data.op === 0) {
          if (data.t === 'INIT_STATE' || data.t === 'PRESENCE_UPDATE') {
            updateDiscordUI(data.d);
          }
        }
      };

      ws.onclose = () => {
        clearInterval(heartbeatInterval);
        setTimeout(connectWebSocket, 5000);
      };
    } catch (e) {}
  }

  function updateDiscordUI(data) {
    const user = data.discord_user;
    if (!user) return;

    if (user.avatar) {
      const avatarUrl = `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=256`;
      setDiscordAvatar(avatarUrl);
      
      const savedProfile = localStorage.getItem('256kb_custom_profile');
      if (!savedProfile || !JSON.parse(savedProfile).avatarUrl) {
        setAvatarImage(avatarUrl);
      }
    }

    const username = user.username || 'prolite_n157';
    const tag = user.discriminator && user.discriminator !== '0' 
      ? `${username}#${user.discriminator}` 
      : `${username}`;

    const tagEl = document.getElementById('discord-tag-val');
    if (tagEl) tagEl.textContent = tag;

    const statusDot = document.getElementById('discord-status-dot');
    const statusLabel = document.getElementById('discord-status-label');
    const status = data.discord_status || 'offline';

    if (statusDot) {
      statusDot.className = `discord-status-dot ${status}`;
    }

    if (statusLabel) {
      if (data.listening_to_spotify && data.spotify) {
        statusLabel.textContent = `Listening to ${data.spotify.song} - ${data.spotify.artist}`;
      } else {
        const customActivity = data.activities?.find(a => a.type === 0 || a.type === 4 || a.type === 2);
        if (customActivity && customActivity.name) {
          statusLabel.textContent = `Playing ${customActivity.name}`;
        } else {
          const statusMap = {
            online: 'Online on Discord',
            idle: 'Idle on Discord',
            dnd: 'Do Not Disturb',
            offline: 'Offline'
          };
          statusLabel.textContent = statusMap[status] || 'Discord';
        }
      }
    }
  }

  fetchPresence();
  connectWebSocket();
  setInterval(fetchPresence, 10000);
}

// --- 3. Discord 1-Click Copy Handlers ---
function initDiscordActions() {
  const presenceCard = document.getElementById('btn-copy-discord');
  const dockDiscordBtn = document.getElementById('dock-btn-discord');
  const tagVal = document.getElementById('discord-tag-val');
  const copyLabel = document.getElementById('discord-copy-label');

  function copyTag() {
    const tag = tagVal ? tagVal.textContent.trim() : 'prolite_n157';
    navigator.clipboard.writeText(tag).then(() => {
      if (copyLabel) copyLabel.textContent = 'Copied!';
      showToast(`Discord copied: ${tag}`);
      setTimeout(() => {
        if (copyLabel) copyLabel.textContent = 'Copy';
      }, 2200);
    });
  }

  if (presenceCard) {
    presenceCard.addEventListener('click', (e) => {
      e.stopPropagation();
      copyTag();
    });
  }

  if (dockDiscordBtn) {
    dockDiscordBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      copyTag();
    });
  }
}

// --- 4. Avatar Image Picker ---
function initAvatarPicker() {
  const avatarZone = document.getElementById('avatar-click-zone');
  const fileInput = document.getElementById('avatar-file-input');

  if (avatarZone && fileInput) {
    avatarZone.addEventListener('click', () => {
      fileInput.click();
    });

    fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
          const dataUrl = event.target.result;
          setAvatarImage(dataUrl);
          
          let current = getStoredProfile();
          current.avatarUrl = dataUrl;
          localStorage.setItem('256kb_custom_profile', JSON.stringify(current));
          showToast('Profile picture updated');
        };
        reader.readAsDataURL(file);
      }
    });
  }
}

function setAvatarImage(url) {
  const img = document.getElementById('avatar-image');
  const fallback = document.getElementById('avatar-fallback');
  if (!img || !fallback) return;

  if (url && url.trim() !== '') {
    img.src = url;
    img.style.display = 'block';
    fallback.style.display = 'none';
  } else {
    img.style.display = 'none';
    fallback.style.display = 'flex';
  }
}

function setDiscordAvatar(url) {
  const img = document.getElementById('discord-avatar-img');
  const fallback = document.getElementById('discord-avatar-fallback');
  if (!img || !fallback) return;

  if (url && url.trim() !== '') {
    img.src = url;
    img.style.display = 'block';
    fallback.style.display = 'none';
  } else {
    img.style.display = 'none';
    fallback.style.display = 'flex';
  }
}

// --- 5. Real Standards-Compliant QR Code (100% Scannable via API) ---
function initQRAndShare() {
  const btnShowQR = document.getElementById('btn-show-qr');
  const modalQR = document.getElementById('modal-qr');
  const btnCloseQR = document.getElementById('btn-close-qr');
  const btnShareLink = document.getElementById('btn-share-link');
  const btnCopyQrUrl = document.getElementById('btn-copy-qr-url');
  const qrDisplayUrl = document.getElementById('qr-display-url');
  const qrImage = document.getElementById('qr-code-image');

  const currentUrl = (window.location.protocol.startsWith('http') ? window.location.href : 'https://256kb.xyz');

  if (qrDisplayUrl) {
    qrDisplayUrl.textContent = currentUrl;
  }

  if (qrImage) {
    qrImage.src = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(currentUrl)}&margin=10`;
  }

  if (btnShowQR && modalQR) {
    btnShowQR.addEventListener('click', (e) => {
      e.stopPropagation();
      if (qrImage) {
        qrImage.src = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(currentUrl)}&margin=10`;
      }
      modalQR.classList.add('open');
    });
  }

  if (btnCloseQR && modalQR) {
    btnCloseQR.addEventListener('click', () => {
      modalQR.classList.remove('open');
    });
  }

  if (modalQR) {
    modalQR.addEventListener('click', (e) => {
      if (e.target === modalQR) modalQR.classList.remove('open');
    });
  }

  if (btnShareLink) {
    btnShareLink.addEventListener('click', (e) => {
      e.stopPropagation();
      if (navigator.share) {
        navigator.share({
          title: '256KB.XYZ — 256KB',
          text: 'Official business card for 256KB',
          url: currentUrl
        }).catch(() => {});
      } else {
        navigator.clipboard.writeText(currentUrl);
        showToast('Link copied to clipboard');
      }
    });
  }

  if (btnCopyQrUrl) {
    btnCopyQrUrl.addEventListener('click', () => {
      navigator.clipboard.writeText(currentUrl);
      showToast('Link copied');
    });
  }
}

// --- 6. Customizer Drawer ---
function getStoredProfile() {
  const saved = localStorage.getItem('256kb_custom_profile');
  if (saved) {
    try {
      return Object.assign({}, CONFIG, JSON.parse(saved));
    } catch(e) {}
  }
  return Object.assign({}, CONFIG);
}

function initCustomizer() {
  const toggleBtn = document.getElementById('btn-toggle-customizer');
  const drawer = document.getElementById('customizer-drawer');
  const saveBtn = document.getElementById('btn-save-cust');

  if (toggleBtn && drawer) {
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      drawer.classList.toggle('active');
    });
  }

  const current = getStoredProfile();
  applyConfigToDOM(current);

  if (saveBtn) {
    saveBtn.addEventListener('click', () => {
      const updated = {
        name: document.getElementById('cust-name').value.trim() || CONFIG.name,
        handle: document.getElementById('cust-company').value.trim() || CONFIG.handle,
        bio: document.getElementById('cust-bio').value.trim() || CONFIG.bio,
        avatarUrl: document.getElementById('cust-avatar-url').value.trim() || current.avatarUrl,
        discordId: document.getElementById('cust-discord-id').value.trim() || CONFIG.discordId
      };

      localStorage.setItem('256kb_custom_profile', JSON.stringify(updated));
      applyConfigToDOM(updated);
      drawer.classList.remove('active');
      showToast('Profile saved');
    });
  }
}

function applyConfigToDOM(data) {
  if (document.getElementById('display-name')) document.getElementById('display-name').textContent = data.name;
  if (document.getElementById('display-handle')) document.getElementById('display-handle').textContent = data.handle;
  if (document.getElementById('display-bio')) document.getElementById('display-bio').textContent = data.bio;
  
  if (data.avatarUrl) {
    setAvatarImage(data.avatarUrl);
    if (document.getElementById('cust-avatar-url')) document.getElementById('cust-avatar-url').value = data.avatarUrl;
  }

  if (document.getElementById('cust-name')) document.getElementById('cust-name').value = data.name;
  if (document.getElementById('cust-company')) document.getElementById('cust-company').value = data.handle;
  if (document.getElementById('cust-bio')) document.getElementById('cust-bio').value = data.bio;
  if (document.getElementById('cust-discord-id')) document.getElementById('cust-discord-id').value = data.discordId || CONFIG.discordId;
}

// --- 7. Apple Style Theme Switcher (White / Dark Gray) ---
function initAppleThemeSwitch() {
  const switchBtn = document.getElementById('theme-switch');
  if (!switchBtn) return;

  const savedTheme = localStorage.getItem('256kb_apple_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);

  switchBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('256kb_apple_theme', next);
    showToast(next === 'light' ? 'Light mode' : 'Dark mode');
  });
}

// --- 8. Toast Notifications ---
let toastTimeout;
function showToast(msg) {
  const toast = document.getElementById('toast-element');
  const msgEl = document.getElementById('toast-message');
  if (!toast || !msgEl) return;

  msgEl.textContent = msg;
  toast.classList.add('show');

  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.remove('show');
  }, 2200);
}

// --- 9. Init on DOM Ready ---
document.addEventListener('DOMContentLoaded', () => {
  init3DCubeCanvas();
  initLanyardPresence();
  initDiscordActions();
  initAvatarPicker();
  initQRAndShare();
  initCustomizer();
  initAppleThemeSwitch();
});
