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

  let rafId = null;
  let running = false;

  function render() {
    if (!running) return;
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

    rafId = requestAnimationFrame(render);
  }

  return {
    start() {
      if (running) return;
      running = true;
      resize();
      render();
    },
    stop() {
      running = false;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      ctx.clearRect(0, 0, width, height);
    }
  };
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

// --- 6. Apple Style Theme Switcher (White / Dark Gray) ---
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

// --- 7. Toast Notifications ---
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

// --- 8. Slide-Out Drawer: Dynamic GitHub Repositories (@256-kb) ---
function initGitHubDrawer() {
  const drawerToggle = document.getElementById('drawer-toggle');
  const drawerSidebar = document.getElementById('drawer-sidebar');
  const drawerOverlay = document.getElementById('drawer-overlay');
  const btnCloseDrawer = document.getElementById('btn-close-drawer');
  const searchInput = document.getElementById('drawer-search-input');
  const reposContainer = document.getElementById('drawer-repos-list');
  const repoCountBadge = document.getElementById('drawer-repo-count');

  if (!drawerToggle || !drawerSidebar || !drawerOverlay) return;

  let cachedRepos = [];
  let isFetched = false;

  const LANG_COLORS = {
    JavaScript: '#f1e05a',
    TypeScript: '#3178c6',
    HTML: '#e34c26',
    CSS: '#563d7c',
    Python: '#3572A5',
    Rust: '#dea584',
    Go: '#00ADD8',
    C: '#555555',
    'C++': '#f34b7d',
    'C#': '#178600',
    Java: '#b07219',
    PHP: '#4F5D95',
    Shell: '#89e051',
    Vue: '#41b883',
    Svelte: '#ff3e00',
    Dart: '#00B4AB',
    Kotlin: '#A97BFF',
    Swift: '#F05138'
  };

  function openDrawer() {
    drawerSidebar.classList.add('open');
    drawerOverlay.classList.add('open');
    drawerSidebar.setAttribute('aria-hidden', 'false');
    drawerOverlay.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    if (!isFetched) {
      loadRepos();
    }
  }

  function closeDrawer() {
    drawerSidebar.classList.remove('open');
    drawerOverlay.classList.remove('open');
    drawerSidebar.setAttribute('aria-hidden', 'true');
    drawerOverlay.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  drawerToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    openDrawer();
  });

  if (btnCloseDrawer) {
    btnCloseDrawer.addEventListener('click', (e) => {
      e.stopPropagation();
      closeDrawer();
    });
  }

  drawerOverlay.addEventListener('click', closeDrawer);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawerSidebar.classList.contains('open')) {
      closeDrawer();
    }
  });

  function renderSkeletons() {
    if (!reposContainer) return;
    reposContainer.innerHTML = Array(4).fill(0).map(() => `
      <div class="repo-skeleton">
        <div class="skeleton-line skeleton-title"></div>
        <div class="skeleton-line skeleton-desc"></div>
        <div class="skeleton-line skeleton-meta"></div>
      </div>
    `).join('');
  }

  function formatTimeAgo(dateString) {
    const date = new Date(dateString);
    const now = new Date();
    const diffSec = Math.floor((now - date) / 1000);
    if (isNaN(diffSec)) return '';

    if (diffSec < 60) return 'just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 30) return `${diffDays}d ago`;
    const diffMonths = Math.floor(diffDays / 30);
    if (diffMonths < 12) return `${diffMonths}mo ago`;
    const diffYears = Math.floor(diffDays / 365);
    return `${diffYears}y ago`;
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function renderRepos(repos) {
    if (!reposContainer) return;

    if (!repos || repos.length === 0) {
      reposContainer.innerHTML = `
        <div class="drawer-status-msg">
          <div class="drawer-status-title">No repositories found</div>
          <div class="drawer-status-desc">Try modifying your search query.</div>
        </div>
      `;
      return;
    }

    reposContainer.innerHTML = repos.map((repo) => {
      const name = escapeHtml(repo.name);
      const desc = repo.description ? escapeHtml(repo.description) : 'No description provided';
      const lang = repo.language ? escapeHtml(repo.language) : null;
      const langColor = lang && LANG_COLORS[lang] ? LANG_COLORS[lang] : '#94a3b8';
      const stars = repo.stargazers_count || 0;
      const isFork = repo.fork;
      const updated = formatTimeAgo(repo.pushed_at || repo.updated_at);

      const isMainSite = (repo.name || '').toLowerCase() === '256-kb.github.io';
      const hasPages = Boolean(repo.has_pages);
      const rawHomepage = repo.homepage ? repo.homepage.trim() : '';
      const homepageValid = rawHomepage.startsWith('http://') || rawHomepage.startsWith('https://');

      let liveUrl = null;
      if (isMainSite) {
        liveUrl = 'https://256kb.xyz';
      } else if (homepageValid) {
        liveUrl = rawHomepage;
      } else if (hasPages) {
        liveUrl = `https://256-kb.github.io/${encodeURIComponent(repo.name)}/`;
      }

      return `
        <div class="repo-card" data-repo-url="${escapeHtml(repo.html_url)}">
          <div class="repo-top-row">
            <div class="repo-name-wrap">
              <a href="${escapeHtml(repo.html_url)}" target="_blank" rel="noopener noreferrer" class="repo-name-link" title="Open repository: ${name}">
                <span class="repo-name">${name}</span>
              </a>
            </div>
            <div class="repo-actions-top">
              ${liveUrl ? `
                <a href="${escapeHtml(liveUrl)}" target="_blank" rel="noopener noreferrer" class="repo-live-btn" title="Open Live Demo (${escapeHtml(liveUrl)})">
                  <span class="live-dot"></span>
                  <span>Live Demo</span>
                  <svg class="icon-live" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                    <polyline points="15 3 21 3 21 9"></polyline>
                    <line x1="10" y1="14" x2="21" y2="3"></line>
                  </svg>
                </a>
              ` : ''}
              <a href="${escapeHtml(repo.html_url)}" target="_blank" rel="noopener noreferrer" class="repo-icon-btn" title="View Source on GitHub">
                <svg class="repo-external-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                  <polyline points="15 3 21 3 21 9"></polyline>
                  <line x1="10" y1="14" x2="21" y2="3"></line>
                </svg>
              </a>
            </div>
          </div>
          <p class="repo-desc">${desc}</p>
          <div class="repo-meta-row">
            ${lang ? `
              <span class="repo-lang">
                <span class="repo-lang-dot" style="background-color: ${langColor};"></span>
                <span>${lang}</span>
              </span>
            ` : ''}
            ${stars > 0 ? `
              <span class="repo-stars" title="${stars} Stars">
                <svg viewBox="0 0 24 24"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
                <span>${stars}</span>
              </span>
            ` : ''}
            ${isFork ? `<span class="repo-fork-badge">Fork</span>` : ''}
            ${updated ? `<span class="repo-updated">${updated}</span>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  async function loadRepos() {
    renderSkeletons();
    if (repoCountBadge) repoCountBadge.textContent = 'Loading repos...';

    const CACHE_KEY = '256kb_github_repos_cache';
    const CACHE_TIME_KEY = '256kb_github_repos_cache_time';
    const cachedData = sessionStorage.getItem(CACHE_KEY);
    const cachedTime = sessionStorage.getItem(CACHE_TIME_KEY);

    if (cachedData && cachedTime && (Date.now() - parseInt(cachedTime, 10) < 10 * 60 * 1000)) {
      try {
        cachedRepos = JSON.parse(cachedData);
        isFetched = true;
        updateRepoCount(cachedRepos.length);
        renderRepos(cachedRepos);
        return;
      } catch (e) {}
    }

    try {
      const res = await fetch('https://api.github.com/users/256-kb/repos?sort=updated&per_page=100');
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      
      cachedRepos = Array.isArray(data) ? data : [];
      isFetched = true;

      try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify(cachedRepos));
        sessionStorage.setItem(CACHE_TIME_KEY, Date.now().toString());
      } catch (e) {}

      updateRepoCount(cachedRepos.length);
      renderRepos(cachedRepos);
    } catch (err) {
      if (repoCountBadge) repoCountBadge.textContent = 'Error loading';
      if (reposContainer) {
        reposContainer.innerHTML = `
          <div class="drawer-status-msg">
            <div class="drawer-status-title">Unable to load repositories</div>
            <div class="drawer-status-desc">GitHub API rate limit exceeded or offline.</div>
            <button class="drawer-retry-btn" id="btn-drawer-retry">Retry</button>
          </div>
        `;
        const retryBtn = document.getElementById('btn-drawer-retry');
        if (retryBtn) {
          retryBtn.addEventListener('click', () => {
            isFetched = false;
            loadRepos();
          });
        }
      }
    }
  }

  function updateRepoCount(count) {
    if (!repoCountBadge) return;
    repoCountBadge.textContent = `${count} ${count === 1 ? 'repository' : 'repositories'}`;
  }

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const query = e.target.value.toLowerCase().trim();
      if (!query) {
        renderRepos(cachedRepos);
        updateRepoCount(cachedRepos.length);
        return;
      }

      const filtered = cachedRepos.filter(repo => {
        const name = (repo.name || '').toLowerCase();
        const desc = (repo.description || '').toLowerCase();
        const lang = (repo.language || '').toLowerCase();
        return name.includes(query) || desc.includes(query) || lang.includes(query);
      });

      renderRepos(filtered);
      if (repoCountBadge) {
        repoCountBadge.textContent = `${filtered.length} found`;
      }
    });
  }

  if (reposContainer) {
    reposContainer.addEventListener('click', (e) => {
      if (e.target.closest('.repo-live-btn')) return;
      const card = e.target.closest('.repo-card');
      if (card && !e.target.closest('.repo-name-link, .repo-icon-btn')) {
        const url = card.getAttribute('data-repo-url');
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
      }
    });
  }
}

// --- 9. Background Controller: Nantes FPV Video (2x) <-> 3D Cube ---
function initBackgroundController() {
  const video = document.getElementById('bg-video');
  const toggleBtn = document.getElementById('bg-mode-toggle');
  const toggleLabel = document.getElementById('bg-toggle-label');
  const cubeController = init3DCubeCanvas();

  const applySpeed = () => {
    if (!video) return;
    video.defaultPlaybackRate = 2.0;
    video.playbackRate = 2.0;
  };

  if (video) {
    applySpeed();
    video.addEventListener('loadedmetadata', applySpeed);
    video.addEventListener('play', applySpeed);
    video.addEventListener('canplay', () => {
      applySpeed();
      if ((document.body.getAttribute('data-bg') || 'video') === 'video' && video.paused) {
        video.play().catch(() => {});
      }
    });
  }

  function setMode(mode) {
    const isCube = mode === 'cube';
    document.body.setAttribute('data-bg', isCube ? 'cube' : 'video');
    try {
      localStorage.setItem('256kb-bg-mode', isCube ? 'cube' : 'video');
    } catch (e) {}

    if (toggleLabel) {
      toggleLabel.textContent = isCube ? 'Vidéo' : '3D Cube';
    }
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-pressed', String(isCube));
      toggleBtn.title = isCube ? 'Revenir à la vidéo FPV' : 'Remettre le Cube 3D';
    }

    if (isCube) {
      if (video && !video.paused) video.pause();
      if (cubeController) cubeController.start();
    } else {
      if (cubeController) cubeController.stop();
      if (video) {
        applySpeed();
        video.play().catch(() => {});
      }
    }
  }

  let savedMode = 'video';
  try {
    const stored = localStorage.getItem('256kb-bg-mode');
    if (stored === 'cube' || stored === 'video') savedMode = stored;
  } catch (e) {}

  setMode(savedMode);

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      const current = document.body.getAttribute('data-bg') || 'video';
      setMode(current === 'video' ? 'cube' : 'video');
    });
  }
}

// --- 10. Init on DOM Ready ---
document.addEventListener('DOMContentLoaded', () => {
  initBackgroundController();
  initLanyardPresence();
  initDiscordActions();
  initAvatarPicker();
  initQRAndShare();
  initAppleThemeSwitch();

  try {
    initGitHubDrawer();
  } catch (err) {
    console.error('Drawer error:', err);
  }
});

