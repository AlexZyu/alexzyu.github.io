/* ============================================================================
 * Scholar Studio · GitHub OAuth（复用现有 Cloudflare Worker）与 Git Trees 原子发布引擎
 * ============================================================================ */
(function (root) {
  'use strict';

  var CONFIG = {
    owner: 'AlexZyu',
    repo: 'alexzyu.github.io',
    branch: 'master',
    siteId: 'alexzyu.github.io',
    oauthWorkerUrl: 'https://sveltia-cms-auth.a1exzyu1226-ffa.workers.dev',
    tokenStorageKey: 'scholar_studio_github_token'
  };

  var PRIVATE_REPO_DEFAULTS = {
    owner: 'AlexZyu',
    repo: 'scholar-private-data',
    path: 'submissions.yml'
  };

  var PRIVATE_REPO_STORAGE_KEY = 'scholar_studio_private_repo';

  function sanitizePrivateRepoConfig(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var owner = String(src.owner || '').trim() || PRIVATE_REPO_DEFAULTS.owner;
    var repo = String(src.repo || '').trim() || PRIVATE_REPO_DEFAULTS.repo;
    var path = String(src.path || '').trim().replace(/^\/+/, '') || PRIVATE_REPO_DEFAULTS.path;
    return { owner: owner, repo: repo, path: path };
  }

  function getPrivateRepoConfig() {
    try {
      var raw = window.localStorage.getItem(PRIVATE_REPO_STORAGE_KEY);
      if (!raw) return sanitizePrivateRepoConfig(PRIVATE_REPO_DEFAULTS);
      return sanitizePrivateRepoConfig(JSON.parse(raw));
    } catch (e) {
      return sanitizePrivateRepoConfig(PRIVATE_REPO_DEFAULTS);
    }
  }

  function savePrivateRepoConfig(cfg) {
    var clean = sanitizePrivateRepoConfig(cfg);
    try {
      window.localStorage.setItem(PRIVATE_REPO_STORAGE_KEY, JSON.stringify(clean));
    } catch (e) {}
    return clean;
  }

  function apiBase() {
    return 'https://api.github.com/repos/' + CONFIG.owner + '/' + CONFIG.repo;
  }

  function getSavedToken() {
    try {
      return window.localStorage.getItem(CONFIG.tokenStorageKey) || '';
    } catch (e) {
      return '';
    }
  }

  function saveToken(token) {
    try {
      if (token) window.localStorage.setItem(CONFIG.tokenStorageKey, token);
      else window.localStorage.removeItem(CONFIG.tokenStorageKey);
    } catch (e) {
      // ignore storage quota / private mode errors
    }
  }

  function decodeBase64Utf8(b64) {
    var clean = String(b64 || '').replace(/\s+/g, '');
    var binStr = atob(clean);
    var bytes = new Uint8Array(binStr.length);
    for (var i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  }

  function encodeBase64Utf8(str) {
    var bytes = new TextEncoder().encode(String(str == null ? '' : str));
    var bin = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function ghFetch(url, token, options) {
    var opts = options || {};
    var headers = Object.assign({
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    }, opts.headers || {});
    if (token) {
      headers['Authorization'] = 'Bearer ' + token;
    }
    return fetch(url, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store'
    }).then(function (resp) {
      return resp.text().then(function (text) {
        var json = null;
        try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
        if (!resp.ok) {
          var msg = (json && json.message) ? json.message : ('HTTP ' + resp.status);
          var err = new Error('GitHub API 错误（' + resp.status + '）：' + msg);
          err.status = resp.status;
          err.payload = json;
          throw err;
        }
        return json;
      });
    });
  }

  /**
   * 复用现有 sveltia-cms-auth Cloudflare Worker 的标准 OAuth 弹窗握手协议
   * 1. 打开 /auth?provider=github&site_id=alexzyu.github.io&scope=repo
   * 2. 收到 authorizing:github -> 回发 authorizing:github
   * 3. 收到 authorization:github:success:{...} -> 提取 token
   */
  function loginWithOAuthPopup() {
    return new Promise(function (resolve, reject) {
      var workerOrigin = new URL(CONFIG.oauthWorkerUrl).origin;
      var authUrl = CONFIG.oauthWorkerUrl.replace(/\/$/, '') +
        '/auth?provider=github&site_id=' + encodeURIComponent(CONFIG.siteId) +
        '&scope=repo';

      var w = 600;
      var h = 720;
      var left = Math.max(0, Math.round((window.screen.width - w) / 2));
      var top = Math.max(0, Math.round((window.screen.height - h) / 2));
      var popup = window.open(
        authUrl,
        'scholar_studio_github_oauth',
        'width=' + w + ',height=' + h + ',left=' + left + ',top=' + top + ',resizable=yes,scrollbars=yes'
      );

      if (!popup) {
        reject(new Error('浏览器拦截了登录弹窗，请允许本页面弹出窗口后重试，或改用下方 Token 登录。'));
        return;
      }

      var settled = false;
      var pollTimer = null;

      function cleanup() {
        window.removeEventListener('message', onMessage);
        if (pollTimer) clearInterval(pollTimer);
        try { if (popup && !popup.closed) popup.close(); } catch (e) {}
      }

      function onMessage(event) {
        if (event.origin !== workerOrigin) return;
        var data = event.data;
        if (data === 'authorizing:github') {
          if (event.source && typeof event.source.postMessage === 'function') {
            event.source.postMessage('authorizing:github', event.origin);
          }
          return;
        }
        if (typeof data === 'string' && data.indexOf('authorization:github:success:') === 0) {
          settled = true;
          cleanup();
          try {
            var payload = JSON.parse(data.slice('authorization:github:success:'.length));
            if (payload && payload.token) {
              saveToken(payload.token);
              resolve(payload.token);
            } else {
              reject(new Error('OAuth 响应缺少 token 字段'));
            }
          } catch (e) {
            reject(new Error('无法解析 OAuth 响应：' + e.message));
          }
          return;
        }
        if (typeof data === 'string' && data.indexOf('authorization:github:error:') === 0) {
          settled = true;
          cleanup();
          var errRaw = data.slice('authorization:github:error:'.length);
          var errMsg = errRaw;
          try {
            var parsedErr = JSON.parse(errRaw);
            errMsg = parsedErr.message || parsedErr.error || errRaw;
          } catch (e) {}
          reject(new Error('GitHub 授权失败：' + errMsg));
        }
      }

      window.addEventListener('message', onMessage);
      pollTimer = setInterval(function () {
        if (!settled && popup && popup.closed) {
          settled = true;
          cleanup();
          reject(new Error('登录窗口已关闭，授权未完成。'));
        }
      }, 500);
    });
  }

  function fetchCurrentUser(token) {
    return ghFetch('https://api.github.com/user', token);
  }

  function fetchRepoFile(token, filePath) {
    var encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
    var url = apiBase() + '/contents/' + encodedPath + '?ref=' + encodeURIComponent(CONFIG.branch);
    return ghFetch(url, token).then(function (data) {
      return {
        path: filePath,
        sha: data.sha,
        content: decodeBase64Utf8(data.content || '')
      };
    });
  }

  /**
   * 一次原子 Commit 发布全部待提交文件（文本文件 + base64 二进制 PDF）
   * @param {string} token
   * @param {Object} payload { textFiles: [{path, content}], binaryFiles: [{path, base64}], message: string }
   */
  function publishAtomicCommit(token, payload) {
    var textFiles = Array.isArray(payload.textFiles) ? payload.textFiles : [];
    var binaryFiles = Array.isArray(payload.binaryFiles) ? payload.binaryFiles : [];
    var message = payload.message || 'chore(studio): 更新学术成果数据';

    if (textFiles.length === 0 && binaryFiles.length === 0) {
      return Promise.reject(new Error('没有需要发布的改动'));
    }

    var headSha = '';
    var baseTreeSha = '';

    // 1. 获取当前分支 HEAD SHA
    return ghFetch(apiBase() + '/git/ref/heads/' + encodeURIComponent(CONFIG.branch), token)
      .then(function (refData) {
        headSha = refData.object.sha;
        // 2. 获取基础 Tree SHA
        return ghFetch(apiBase() + '/git/commits/' + headSha, token);
      })
      .then(function (commitData) {
        baseTreeSha = commitData.tree.sha;
        // 3. 为二进制文件（如新 PDF）和文本文件统一创建 Git Blob（避免编码问题）
        var blobPromises = [];

        binaryFiles.forEach(function (bf) {
          blobPromises.push(
            ghFetch(apiBase() + '/git/blobs', token, {
              method: 'POST',
              body: { content: bf.base64, encoding: 'base64' }
            }).then(function (blob) {
              return { path: bf.path, mode: '100644', type: 'blob', sha: blob.sha };
            })
          );
        });

        textFiles.forEach(function (tf) {
          blobPromises.push(
            ghFetch(apiBase() + '/git/blobs', token, {
              method: 'POST',
              body: { content: encodeBase64Utf8(tf.content), encoding: 'base64' }
            }).then(function (blob) {
              return { path: tf.path, mode: '100644', type: 'blob', sha: blob.sha };
            })
          );
        });

        return Promise.all(blobPromises);
      })
      .then(function (treeEntries) {
        // 4. 创建新的 Git Tree
        return ghFetch(apiBase() + '/git/trees', token, {
          method: 'POST',
          body: {
            base_tree: baseTreeSha,
            tree: treeEntries
          }
        });
      })
      .then(function (newTree) {
        // 5. 创建单个原子 Commit
        return ghFetch(apiBase() + '/git/commits', token, {
          method: 'POST',
          body: {
            message: message,
            tree: newTree.sha,
            parents: [headSha]
          }
        });
      })
      .then(function (newCommit) {
        // 6. 原子推进分支指针
        return ghFetch(apiBase() + '/git/refs/heads/' + encodeURIComponent(CONFIG.branch), token, {
          method: 'PATCH',
          body: { sha: newCommit.sha, force: false }
        }).then(function () {
          return {
            sha: newCommit.sha,
            shortSha: newCommit.sha.slice(0, 7),
            commitUrl: 'https://github.com/' + CONFIG.owner + '/' + CONFIG.repo + '/commit/' + newCommit.sha,
            actionsUrl: 'https://github.com/' + CONFIG.owner + '/' + CONFIG.repo + '/actions'
          };
        });
      });
  }

  /**
   * 通过 DOI 并发/降级抓取 Crossref 与 OpenAlex 元数据
   */
  function fetchDoiMetadata(rawDoi) {
    var cleanDoi = String(rawDoi || '').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '');
    if (!cleanDoi) {
      return Promise.reject(new Error('请先输入有效的 DOI'));
    }
    var citation = root.ScholarCitation;
    var crossrefUrl = 'https://api.crossref.org/works/' + encodeURIComponent(cleanDoi);
    var openAlexUrl = 'https://api.openalex.org/works/https://doi.org/' + encodeURIComponent(cleanDoi);

    function tryCrossref() {
      return fetch(crossrefUrl, { headers: { 'Accept': 'application/json' } })
        .then(function (r) {
          if (!r.ok) throw new Error('Crossref HTTP ' + r.status);
          return r.json();
        })
        .then(function (d) {
          return citation.normalizeCrossrefWork(d && d.message);
        });
    }

    function tryOpenAlex() {
      return fetch(openAlexUrl, { headers: { 'Accept': 'application/json' } })
        .then(function (r) {
          if (!r.ok) throw new Error('OpenAlex HTTP ' + r.status);
          return r.json();
        })
        .then(function (d) {
          return citation.normalizeOpenAlexWork(d);
        });
    }

    return tryCrossref()
      .then(function (cr) {
        if (cr && cr.title_en && cr.authors && cr.authors.length > 0) {
          return { source: 'Crossref', data: cr };
        }
        return tryOpenAlex().then(function (oa) {
          return { source: 'OpenAlex', data: oa || cr };
        }, function () {
          return { source: 'Crossref', data: cr };
        });
      })
      .catch(function () {
        return tryOpenAlex().then(function (oa) {
          if (!oa) throw new Error('Crossref 与 OpenAlex 均未查到该 DOI');
          return { source: 'OpenAlex', data: oa };
        });
      });
  }

  /**
   * 从独立私有仓库读取私密投稿数据文件（物理隔离于公开站仓库）
   */
  function fetchPrivateFile(token, cfg) {
    var c = sanitizePrivateRepoConfig(cfg || getPrivateRepoConfig());
    var repoApi = 'https://api.github.com/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo);
    var encodedPath = c.path.split('/').map(encodeURIComponent).join('/');

    return ghFetch(repoApi, token).catch(function (err) {
      if (err && (err.status === 404 || err.status === 403)) {
        throw new Error('无法访问私有仓库 ' + c.owner + '/' + c.repo + '（HTTP ' + err.status + '），请确认该仓库存在且当前登录账号拥有 repo 读写权限。');
      }
      throw err;
    }).then(function (repoInfo) {
      var branch = (repoInfo && repoInfo.default_branch) || 'main';
      var isPrivate = !!(repoInfo && repoInfo.private);
      var repoUrl = (repoInfo && repoInfo.html_url) || ('https://github.com/' + c.owner + '/' + c.repo);
      var fileUrl = repoApi + '/contents/' + encodedPath + '?ref=' + encodeURIComponent(branch);

      return ghFetch(fileUrl, token).then(function (data) {
        return {
          exists: true,
          branch: branch,
          isPrivate: isPrivate,
          sha: (data && data.sha) || '',
          content: decodeBase64Utf8((data && data.content) || ''),
          repoUrl: repoUrl
        };
      }, function (err) {
        if (err && err.status === 404) {
          return {
            exists: false,
            branch: branch,
            isPrivate: isPrivate,
            sha: '',
            content: '',
            repoUrl: repoUrl
          };
        }
        throw err;
      });
    });
  }

  /**
   * 通过 Contents API 单文件原子写回独立私有仓库（绝不与公开站 publishAtomicCommit 混用）
   */
  function savePrivateFile(token, cfg, content, sha, message) {
    var c = sanitizePrivateRepoConfig(cfg || getPrivateRepoConfig());
    var repoApi = 'https://api.github.com/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo);
    var encodedPath = c.path.split('/').map(encodeURIComponent).join('/');
    var commitMsg = message || 'chore(private): 更新投稿追踪记录';

    var ensureBranch = (cfg && cfg.branch)
      ? Promise.resolve(String(cfg.branch))
      : ghFetch(repoApi, token).then(function (repoInfo) {
          return (repoInfo && repoInfo.default_branch) || 'main';
        });

    return ensureBranch.then(function (branch) {
      var body = {
        message: commitMsg,
        content: encodeBase64Utf8(content),
        branch: branch
      };
      if (sha) body.sha = sha;
      return ghFetch(repoApi + '/contents/' + encodedPath, token, {
        method: 'PUT',
        body: body
      }).then(function (res) {
        var commitSha = (res && res.commit && res.commit.sha) || '';
        return {
          sha: (res && res.content && res.content.sha) || '',
          commitSha: commitSha,
          shortSha: commitSha.slice(0, 7),
          commitUrl: (res && res.commit && res.commit.html_url) || ('https://github.com/' + c.owner + '/' + c.repo + '/commits/' + branch),
          branch: branch
        };
      });
    });
  }

  var exported = {
    CONFIG: CONFIG,
    PRIVATE_REPO_DEFAULTS: PRIVATE_REPO_DEFAULTS,
    getSavedToken: getSavedToken,
    saveToken: saveToken,
    getPrivateRepoConfig: getPrivateRepoConfig,
    savePrivateRepoConfig: savePrivateRepoConfig,
    loginWithOAuthPopup: loginWithOAuthPopup,
    fetchCurrentUser: fetchCurrentUser,
    fetchRepoFile: fetchRepoFile,
    fetchPrivateFile: fetchPrivateFile,
    savePrivateFile: savePrivateFile,
    publishAtomicCommit: publishAtomicCommit,
    fetchDoiMetadata: fetchDoiMetadata
  };

  root.ScholarGitHub = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof self !== 'undefined' ? self : this);
