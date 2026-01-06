// @ts-nocheck
// ==========================================================================
// ARG Builder Studio - Main Logic Script
// ==========================================================================
// このファイルは、ARG（代替現実ゲーム）作成ツールの主要なロジックを担当します。
// 画面の描画、データ管理、AI生成、そして最終的なゲームの出力（エクスポート）までを制御します。

// --- データ構造と状態管理 ---
// steps: アプリケーションの各ステップ（画面）の定義
const steps = [
    { id: 0, title: "到達目標", desc: "学習者のBefore/After定義" },
    { id: 1, title: "学びの評価", desc: "評価基準の作成" },
    { id: 2, title: "ストーリー作成", desc: "ゲームフローとAI設定" },
    { id: 3, title: "紙資料作成", desc: "導入資料のプレビュー" },
    { id: 4, title: "ビルド・出力", desc: "実行ファイルの書き出し" }
];

let currentStep = 0;
// セッション内で共有されるAPIキー（ブラウザを閉じると消えます）
let globalApiKey = "";
// 変更追跡用フラグ
let hasUnsavedChanges = false;
let autoSaveTimer = null;
const AUTO_SAVE_DELAY = 60000; // 1分ごとに自動保存

// ==========================================================================
// Toast Notification System (トースト通知システム)
// ==========================================================================
// alert()の代わりに使用するカスタム通知システム

/**
 * トースト通知を表示する
 * @param {string} message - 表示するメッセージ
 * @param {string} type - 'success' | 'error' | 'warning' | 'info'
 * @param {number} duration - 表示時間（ミリ秒）デフォルト4000
 */
function showToast(message, type = 'info', duration = 4000) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const icons = {
        success: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="toast-icon"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
        error: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="toast-icon"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
        warning: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="toast-icon"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
        info: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="toast-icon"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
    };

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `
        ${icons[type]}
        <span class="toast-message">${message}</span>
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="toast-close" onclick="this.parentElement.remove()"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    `;

    container.appendChild(toast);

    // Trigger animation
    requestAnimationFrame(() => {
        toast.classList.add('show');
    });

    // Auto remove
    setTimeout(() => {
        toast.classList.add('hiding');
        setTimeout(() => toast.remove(), 300);
    }, duration);
}
window.showToast = showToast;

// ==========================================================================
// Save/Load Project Functions (プロジェクト保存・読み込み)
// ==========================================================================

/**
 * プロジェクトをJSONファイルとしてダウンロード保存
 */
function saveProject() {
    try {
        const dataToSave = {
            version: "3.23",
            savedAt: new Date().toISOString(),
            projectData: projectData,
            globalApiKey: globalApiKey // APIキーも保存（オプション）
        };

        const jsonStr = JSON.stringify(dataToSave, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        const fileName = projectData.meta.title
            ? `${projectData.meta.title.replace(/[^a-z0-9ぁ-んァ-ン一-龥]/gi, '_')}.json`
            : 'arg_project.json';
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        // 保存状態を更新
        markAsSaved();
        showToast('プロジェクトを保存しました', 'success');

        // LocalStorageにもバックアップ保存
        localStorage.setItem('arg_maker_backup', jsonStr);
        localStorage.setItem('arg_maker_backup_time', new Date().toISOString());

    } catch (e) {
        showToast('保存に失敗しました: ' + e.message, 'error');
    }
}
window.saveProject = saveProject;

/**
 * プロジェクトをJSONファイルから読み込み
 */
function loadProject() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';

    input.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const data = JSON.parse(event.target.result);

                if (data.projectData) {
                    projectData = data.projectData;
                    if (data.globalApiKey) {
                        globalApiKey = data.globalApiKey;
                        const keyInput = document.getElementById('global-api-key');
                        if (keyInput) keyInput.value = globalApiKey;
                    }

                    renderNav();
                    renderStep();
                    markAsSaved();
                    showToast('プロジェクトを読み込みました', 'success');
                } else {
                    throw new Error('無効なプロジェクトファイルです');
                }
            } catch (err) {
                showToast('読み込みエラー: ' + err.message, 'error');
            }
        };
        reader.readAsText(file);
    };

    input.click();
}
window.loadProject = loadProject;

/**
 * LocalStorageから自動バックアップを復元
 */
function checkAutoBackup() {
    const backup = localStorage.getItem('arg_maker_backup');
    const backupTime = localStorage.getItem('arg_maker_backup_time');

    if (backup && backupTime) {
        const time = new Date(backupTime);
        const now = new Date();
        const hoursSinceBackup = (now - time) / (1000 * 60 * 60);

        // 24時間以内のバックアップがあれば復元を提案
        if (hoursSinceBackup < 24) {
            const timeStr = time.toLocaleString('ja-JP');
            // 簡易的にconfirmで確認（後でモーダルに変更可能）
            if (confirm(`前回の作業データ (${timeStr}) が見つかりました。\n復元しますか？`)) {
                try {
                    const data = JSON.parse(backup);
                    if (data.projectData) {
                        projectData = data.projectData;
                        if (data.globalApiKey) {
                            globalApiKey = data.globalApiKey;
                        }
                        renderNav();
                        renderStep();
                        showToast('前回のデータを復元しました', 'success');
                    }
                } catch (e) {
                    console.error('Backup restore failed:', e);
                }
            }
        }
    }
}

/**
 * 自動保存（LocalStorageへ）
 */
function autoSave() {
    if (!hasUnsavedChanges) return;

    try {
        const dataToSave = {
            version: "3.23",
            savedAt: new Date().toISOString(),
            projectData: projectData,
            globalApiKey: globalApiKey
        };

        localStorage.setItem('arg_maker_backup', JSON.stringify(dataToSave));
        localStorage.setItem('arg_maker_backup_time', new Date().toISOString());

        console.log('Auto-saved at', new Date().toLocaleTimeString());
    } catch (e) {
        console.error('Auto-save failed:', e);
    }
}

/**
 * 変更があったことをマーク
 */
function markAsUnsaved() {
    hasUnsavedChanges = true;
    const dotEl = document.getElementById('save-status-dot');
    const textEl = document.getElementById('save-status-text');
    if (dotEl) {
        dotEl.classList.remove('bg-slate-400', 'bg-green-500');
        dotEl.classList.add('bg-orange-500');
        // Optional: show text "Unsaved" if desired, or keep it minimal
        if (textEl) {
            textEl.classList.remove('hidden');
            textEl.textContent = '未保存';
        }
    }

    // 自動保存タイマーをリセット
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(autoSave, AUTO_SAVE_DELAY);
}

/**
 * 保存完了をマーク
 */
function markAsSaved() {
    hasUnsavedChanges = false;
    const dotEl = document.getElementById('save-status-dot');
    const textEl = document.getElementById('save-status-text');
    if (dotEl) {
        dotEl.classList.remove('bg-orange-500', 'bg-slate-400');
        dotEl.classList.add('bg-green-500');
        if (textEl) textEl.textContent = '保存済み';

        // 3秒後にグレーに戻す
        setTimeout(() => {
            if (!hasUnsavedChanges) {
                dotEl.classList.remove('bg-green-500');
                dotEl.classList.add('bg-slate-400');
                if (textEl) textEl.classList.add('hidden');
            }
        }, 3000);
    }
}

// ページ離脱時の警告
window.addEventListener('beforeunload', (e) => {
    if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '保存されていない変更があります。ページを離れますか？';
        return e.returnValue;
    }
});

// 入力変更を監視
document.addEventListener('input', (e) => {
    if (e.target.matches('input, textarea, select')) {
        markAsUnsaved();
        // 即座にナビゲーションの進捗を更新
        renderNav();
    }
});

// Theme Management
function initTheme() {
    if (localStorage.theme === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        document.documentElement.classList.add('dark');
    } else {
        document.documentElement.classList.remove('dark');
    }
}
initTheme(); // Run on load

function toggleTheme() {
    if (document.documentElement.classList.contains('dark')) {
        document.documentElement.classList.remove('dark');
        localStorage.theme = 'light';
    } else {
        document.documentElement.classList.add('dark');
        localStorage.theme = 'dark';
    }
}
window.toggleTheme = toggleTheme;

function updateGlobalApiKey(val) {
    globalApiKey = val;
    // Also update any visible inputs if needed, though we are removing them
    console.log("API Key updated");
}

// --- Start Screen Navigation ---
function showEditor() {
    const startScreen = document.getElementById('start-screen');
    const appContainer = document.getElementById('app-container');

    // Fade out start screen
    startScreen.style.transition = 'opacity 0.5s ease';
    startScreen.style.opacity = '0';

    setTimeout(() => {
        startScreen.style.display = 'none';
        appContainer.classList.remove('hidden');
        // Trigger reflow
        void appContainer.offsetWidth;
        appContainer.style.opacity = '1';

        // Show AI Button if it exists
        const aiContainer = document.getElementById('ai-floating-container');
        if (aiContainer) aiContainer.classList.remove('hidden');
    }, 500);
}

function showTutorial() {
    const modal = document.getElementById('tutorial-modal');
    modal.classList.remove('hidden');
}

function hideTutorial() {
    const modal = document.getElementById('tutorial-modal');
    modal.classList.add('hidden');
}

// Make functions globally available
window.showEditor = showEditor;
window.showTutorial = showTutorial;
window.hideTutorial = hideTutorial;

// Default Data (Cleaned for placeholders)
// projectData: ARG作成に必要な全データを格納するメインオブジェクト
// このオブジェクトがJSONとして保存・読み込みされ、最終的にゲームのエクスポートデータとなります。
let projectData = {
    meta: { title: "", author: "" },
    goals: { before: "", after: "" },
    storyOutline: "",
    ice: {
        // Backward Design Concepts
        extensions: { q: "", goal: "" },
        connections: { q: "", goal: "" },
        ideas: { q: "", goal: "" },
        // Detailed Rubric Matrix - Empty starter
        rubricMatrix: [
            {
                category: "",
                i_text: "", i_score: 10,
                c_text: "", c_score: 10,
                e_text: "", e_score: 10
            }
        ]
    },
    // Character (Heroine) Settings - ヒロイン設定
    character: {
        name: "",
        nameReading: "",
        age: "",
        role: "",
        location: "",
        appearance: "",
        personality: "",
        specialTrait: "",
        backstory: ""
    },
    // (Deleted metaParams initialization)
    // Dramatic Missions - ドラマチックミッション（ICE→謎解き変換）
    missions: [
        {
            id: "mission_1",
            name: "",
            iceLevel: "I",
            situation: "",
            characterSOS: "",
            advisorAction: "",
            successResponse: "",
            failureResponse: "",
            learningKeyword: ""
        }
    ],
    // Onboarding Paper Materials
    onboarding: {
        paper1: {
            title: "",
            contents: "",
            howToPlay: ""
        },
        paper2: {
            title: "",
            story: "",
            role: "",
            action: "",
            qrUrl: ""
        },
        paper3: {
            title: "",
            catchphrase: "",
            jobTitle: "",
            description: "",
            searchKeyword: ""
        }
    },
    nodes: [],
    gameSettings: {
        notificationDelay: 3,
        maxTurns: 10,
        initialMessage: ""
    }
};

// テンプレートキャラクター（プリセット）
const templateCharacters = [
    {
        id: 'ren',
        name: 'レン',
        nameReading: 'れん',
        age: '小学5年生',
        role: '知りたがりな小学生',
        icon: 'image/ren.png', // Placeholder
        color: 'from-orange-400 to-red-500',
        personality: '好奇心旺盛で素直。「なんで？」「どうして？」が口癖。難しい言葉はわからないけど、新しいことを知るのが大好き。',
        location: '近所の公園',
        appearance: '泥だらけのTシャツ、絆創膏、キラキラした目',
        specialTrait: '純粋な疑問で、大人が見落としている本質を突く',
        backstory: '学校の授業では満足できず、公園で出会った「物知りな人（あなた）」に色々なことを聞きに来る。',
        description: '好奇心旺盛な小学生が、無邪気な質問であなたに教えを乞う'
    },
    {
        id: 'aoi',
        name: 'アオイ',
        nameReading: 'あおい',
        age: '中学2年生',
        role: '少し反抗期な中学生',
        icon: 'image/aoi.png',
        color: 'from-sky-400 to-blue-500',
        personality: '「勉強なんて役に立たない」と言いつつ、実は世の中の仕組みに興味がある。学校の先生の説明には納得していない。',
        location: '放課後の教室',
        appearance: '着崩した制服、ヘッドホン、少し気だるげな表情',
        specialTrait: '納得がいかないことは絶対に受け入れないが、一度納得すると吸収が早い',
        backstory: '補習をサボっていたところを見つかる。「教科書の説明じゃ分からないから、アンタが教えてよ」と頼ってくる。',
        description: '学校の説明に納得できない中学生が、"本当のこと"を知りたがっている'
    },
    {
        id: 'tsubasa',
        name: 'ツバサ',
        nameReading: 'つばさ',
        age: '高校2年生',
        role: '進路に迷う高校生',
        icon: 'image/tsubasa.png',
        color: 'from-emerald-400 to-green-500',
        personality: '真面目で成績は良いが、詰め込み教育に疲れを感じている。「テストのための暗記」ではなく「生きた知識」を求めている。',
        location: '図書室の窓際',
        appearance: '黒髪、銀縁メガネ、参考書を山積みにしている',
        specialTrait: '既存の知識と新しい知識を結びつける力がある',
        backstory: '進路調査票を前に悩んでいる。「将来何に役立つのか分からない」という不安を解消するために、あなたに話を聞きに来る。',
        description: '将来に不安を感じる高校生が、意味のある「生きた知識」を求めている'
    },
    {
        id: 'minato',
        name: 'ミナト',
        nameReading: 'みなと',
        age: '大学1年生',
        role: '文系学部の大学生',
        icon: 'image/minato.png',
        color: 'from-violet-400 to-purple-500',
        personality: '芸術・文学専攻で、論理的・科学的な話は苦手意識がある。一般教養の単位のために必死だが、専門用語で躓いている。',
        location: '大学のカフェテリア',
        appearance: 'おしゃれな私服、ノートPC、飲みかけのコーヒー',
        specialTrait: '専門外の視点から、ユニークな比喩や解釈を持ち込む',
        backstory: '苦手分野のレポート課題が出て途方に暮れている。「専門用語なしで、僕に分かるように教えてくれませんか？」',
        description: '専門外の分野に苦戦する大学生が、単位取得（と理解）のために助けを求めている'
    }
];

// Placeholder Text Constants (Used for placeholders)
const placeholders = {
    meta: { title: "例：人間中心設計", author: "例：Ryo" },
    goals: {
        before: "例：「ペルソナ」という言葉を曖昧にしか理解していない",
        after: "例：ペルソナを定義し、ターゲットとの違いを理解した上で、活用できる"
    },
    story: "例：プレイヤーが塾のアルバイトに応募し、3秒後に採用メールが届く。その後、担当する生徒とのチャットルームへ案内され、生徒の夢を応援することになる...",
    ice: {
        e_q: "例：独自のカフェを開くなら、どんなペルソナを設定し、どんなサービスを提供するか？",
        e_goal: "例：具体的な状況でペルソナを作成し、施策を提案できる",
        c_q: "例：「ターゲット」と「ペルソナ」の違いは何か？",
        c_goal: "例：関連概念と比較し、ペルソナの役割を構造的に理解する",
        i_q: "例：マーケティングにおける「ペルソナ」とは何か？",
        i_goal: "例：ペルソナの定義（架空の典型的なユーザー像）を説明できる"
    },
    rubric: {
        cat: "例：定義と理解",
        i: "例：ペルソナが「架空の顧客像」であることを正確に記述できている",
        c: "例：単なるターゲット属性との違いを明確に対比できている",
        e: "例：なぜペルソナが必要なのか、その背景や効果まで踏み込んで展開している"
    },
    // Character placeholders - キャラクターのプレースホルダー
    character: {
        name: "例：古都 紡 (Koto Tsumugi)",
        nameReading: "例：ことつむぎ",
        age: "例：17歳（高校2年生）",
        role: "例：学園の謎を解く協力者",
        location: "例：「放課後の境界（リミナル・スクール）」- 夕焼けが永遠に続く、誰もいない学校",
        appearance: "例：少し着崩した制服に、大きめのベージュのカーディガン。ボブカットの黒髪。常にスマートフォンを握りしめている。",
        personality: "例：好奇心旺盛だが、少し臆病。誰かに頼りたいけど、自分でも頑張りたい。",
        specialTrait: "例：感情が揺れると、輪郭が少しだけ「ノイズ」のように乱れる。",
        backstory: "例：かつて教室の隅で震えていた少女。今は「助言者」の力を借りて、学校に閉じ込められた謎を解こうとしている。"
    },
    // Mission placeholders - ミッションのプレースホルダー
    mission: {
        name: "例：『鍵のない放送室と、架空の転校生』",
        situation: "例：ツムギは「放送室」に入りたいが、電子ロックがかかっている。モニターには『この放送は、誰に届けたい？』という問いと、入力を受け付けるカーソルが点滅している。",
        characterSOS: "例：「『全校生徒』じゃダメみたい。エラーメッセージが出たの。『対象が広すぎます。ペルソナを設定してください』だって。ペルソナって……ゲームの名前？仮面のこと？」",
        advisorAction: "例：Webで「ペルソナ 意味 マーケティング」などを検索し、「架空の顧客像（ユーザーモデル）」のことだと教える。",
        successResponse: "例：「架空の……ユーザー像？そっか、ただの『みんな』じゃなくて、たった一人の架空の人物を作るってことね。わかった、やってみる！」",
        failureResponse: "例：「うーん、よくわからないな……。もう少しヒントがほしいかも。」",
        learningKeyword: "例：ペルソナ, 顧客像, ユーザーモデル"
    },
    paper1: {
        title: "例：まず初めにこの紙を読んでください",
        contents: "例：\n・学習ガイダンス（本紙）\n・ゲームスタートガイド（QRコード付き）\n・メモ用紙",
        howToPlay: "例：\n1. ストーリーガイドのQRコードを読み取ってください。\n2. 架空のスマホ画面が表示されます。\n3. 指示に従ってアプリを操作してください。"
    },
    paper2: {
        title: "例：ミッション：未来の講師となれ",
        story: "例：あなたは「未来進学塾」の採用試験を受けることになった塾講師候補生です。採用試験の最終課題は、ある一人の生徒との対話を通じて、彼の学習意欲を引き出すことです。",
        role: "例：未来進学塾のアルバイト講師候補生",
        action: "例：お手持ちのスマートフォンで右のQRコードを読み取り、未来進学塾の採用サイトへアクセスして応募手続きを行ってください。",
        qrUrl: "https://example.com/game/start"
    }
};

// nodeTypes: ゲーム内で使用できるシーン（ノード）の種類定義
const nodeTypes = {
    'os_home': 'ホーム画面', 'search': '検索アプリ', 'web': 'ブラウザ',
    'form': 'フォームアプリ', 'phone': '電話', 'email': 'メール',
    'video': 'ビデオ通話', 'chat': 'チャットアプリ', 'delay': '時間経過演出', 'ending': 'エンディング演出', 'result': '評価結果画面',
    'opening': 'オープニング画面'
};

// Current editing state
let selectedNodeId = "n1";
let selectedMissionId = "mission_1";
let previewChatHistory = [];
let draggedItemIndex = null;

// --- コアUI関数 ---
// アプリケーションの初期化
// コール開始
window.startCall = function () {
    const timerEl = document.getElementById('active-timer');
    const incomingUi = document.getElementById('incoming-ui');
    const activeUi = document.getElementById('call-active-ui');

    if (incomingUi) incomingUi.classList.add('hidden');
    if (activeUi) activeUi.classList.remove('hidden');

    // Timer Start
    let seconds = 0;
    setInterval(() => {
        seconds++;
        const m = Math.floor(seconds / 60).toString().padStart(2, '0');
        const s = (seconds % 60).toString().padStart(2, '0');
        if (timerEl) timerEl.innerText = m + ':' + s;
    }, 1000);

    // Audio (optional)
    // const audio = new Audio('path/to/call_sound.mp3');
    // audio.play();
};

// コール終了
window.endCall = function (nextId) {
    if (nextId && nextId !== 'undefined' && nextId !== 'null') {
        triggerNext(nextId);
    } else {
        currentNodeId = 'virtual_home';
        render();
    }
};

// ==========================================================================
// Main Initialization
// ==========================================================================
window.onload = function () {
    render();

    // Browser Back Button Handling
    window.onpopstate = function (event) {
        if (event.state && event.state.nodeId) {
            currentNodeId = event.state.nodeId;
            render();
        }
    };
};

// ==========================================================================
// Initialization & Routing (初期化と画面遷移)
// ==========================================================================

// アプリケーションの初期化
function init() {
    renderNav();  // ナビゲーションバーの描画
    renderStep(); // 現在のステップの描画
    lucide.createIcons();
    renderSidebarExtras();
}

function renderNav() {
    const nav = document.getElementById('step-nav');

    // Calculate progress for each step
    const stepProgress = calculateStepProgress();

    // ステップボタン一覧（縦の接続線付き）
    nav.innerHTML = steps.map((s, i) => {
        const progress = stepProgress[i];
        const isActive = i === currentStep;
        const isComplete = progress >= 100;
        const isLast = i === steps.length - 1;

        return `
            <div class="relative">
                <!-- 縦の接続線（最後のステップ以外） -->
                ${!isLast ? `
                    <div class="absolute left-[26px] top-[40px] w-0.5 h-[calc(100%-20px)] ${isComplete ? 'bg-green-500' : 'bg-slate-300 dark:bg-slate-700'}"></div>
                ` : ''}
                
                <button onclick="goToStep(${i})" class="relative w-full text-left px-4 py-2.5 text-xs font-medium transition step-item ${isActive ? 'step-active' : 'text-slate-600 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'}">
                    <div class="flex items-center justify-between mb-1">
                        <span class="font-mono tracking-wider flex items-center gap-2">
                            <span class="relative z-10 w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold transition-all duration-300 ${isComplete
                ? 'bg-green-500 text-white'
                : isActive
                    ? 'bg-cyan-500 text-white ring-2 ring-cyan-500/30'
                    : 'bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-400'
            }">
                                ${isComplete ? '✓' : i + 1}
                            </span>
                            ${s.title}
                        </span>
                        <span class="text-[10px] ${progress > 0 ? 'text-cyan-600 dark:text-cyan-400' : 'text-slate-400'}">${Math.round(progress)}%</span>
                    </div>
                    <div class="ml-8 h-1 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div class="h-full ${isComplete ? 'bg-green-500' : 'bg-cyan-500'} transition-all duration-300" style="width: ${progress}%"></div>
                    </div>
                </button>
            </div>
        `;
    }).join('');

    document.getElementById('current-step-title').textContent = `${steps[currentStep].title}`;
    document.getElementById('current-step-desc').textContent = steps[currentStep].desc;
    document.getElementById('step-indicator').textContent = `PHASE ${currentStep + 1} / ${steps.length}`;

    // Render progress stripe bar - 斜めストライプ進捗バーを描画
    const stripeBar = document.getElementById('progress-stripe-bar');
    if (stripeBar) {
        stripeBar.innerHTML = steps.map((_, i) => {
            let stripeClass = 'progress-stripe';
            if (i < currentStep) {
                stripeClass += ' active'; // 完了したステップ
            } else if (i === currentStep) {
                stripeClass += ' current'; // 現在のステップ
            }
            return `<div class="${stripeClass}"></div>`;
        }).join('');
    }

    document.getElementById('btn-prev').disabled = currentStep === 0;
    const nextBtn = document.getElementById('btn-next');
    if (currentStep === 4) { // 最終ステップ（旧Step 5→新Step 4）
        nextBtn.innerHTML = '<span class="flex items-center gap-2">完了 (COMPLETE) <i data-lucide="check" class="w-4 h-4"></i></span>';
        nextBtn.classList.add('bg-green-600', 'hover:bg-green-500');
    } else {
        nextBtn.innerHTML = '<span class="flex items-center gap-2">次へ (NEXT) <i data-lucide="chevron-right" class="w-4 h-4"></i></span>';
        nextBtn.classList.remove('bg-green-600', 'hover:bg-green-500');
    }

    // サイドバーのプロジェクト情報入力欄を初期化
    const projectTitleInput = document.getElementById('sidebar-project-title');
    const projectAuthorInput = document.getElementById('sidebar-project-author');
    if (projectTitleInput && projectTitleInput.value !== (projectData.meta?.title || '')) {
        projectTitleInput.value = projectData.meta?.title || '';
    }
    if (projectAuthorInput && projectAuthorInput.value !== (projectData.meta?.author || '')) {
        projectAuthorInput.value = projectData.meta?.author || '';
    }

    lucide.createIcons();
}

// 各ステップの進捗を計算
function calculateStepProgress() {
    const progress = [];

    // Step 0: 到達目標 (goals.after が埋まったら100%)
    const goals = projectData.goals || {};
    const step0Fields = [goals.after].filter(Boolean).length;
    progress[0] = (step0Fields / 1) * 100;

    // Step 1: 学びの評価 (問い + ルーブリックの全入力欄)
    const ice = projectData.ice || {};
    // 問い (3つ: extensions.q, connections.q, ideas.q)
    const questions = [
        ice.extensions?.q,
        ice.connections?.q,
        ice.ideas?.q
    ].filter(Boolean).length;
    // ルーブリック (各行のcategory, i_text, c_text, e_textが全て埋まっているか)
    const rubric = Array.isArray(ice.rubricMatrix) ? ice.rubricMatrix : [];
    const rubricComplete = rubric.filter(r => r && r.category && r.i_text && r.c_text && r.e_text).length;
    const rubricTotal = rubric.length;
    const step1Total = 3 + rubricTotal; // 3つの問い + ルーブリック行数
    const step1Filled = questions + rubricComplete;
    progress[1] = step1Total > 0 ? (step1Filled / step1Total) * 100 : 0;

    // Step 2: シナリオ構築 (キャラ名 + ミッション1つ以上 + ノード1つ以上)
    const char = projectData.character || {};
    const missions = Array.isArray(projectData.missions) ? projectData.missions : [];
    const nodes = Array.isArray(projectData.nodes) ? projectData.nodes : [];
    const hasChar = char.name ? 1 : 0;
    const hasMission = missions.filter(m => m && m.name).length > 0 ? 1 : 0;
    const hasNode = nodes.length > 0 ? 1 : 0;
    progress[2] = ((hasChar + hasMission + hasNode) / 3) * 100;

    // Step 3: 紙資料 (paper1.title, paper1.qrCode, paper2.story)
    const onboarding = projectData.onboarding || {};
    const paper1 = onboarding.paper1 || {};
    const paper2 = onboarding.paper2 || {};
    const step3Fields = [paper1.title, paper1.qrCode, paper2.story].filter(Boolean).length;
    progress[3] = (step3Fields / 3) * 100;

    // Step 4: ビルド出力 (ダウンロード完了したら100%)
    progress[4] = window.gameDownloaded ? 100 : 0;

    return progress;
}

function goToStep(index) {
    currentStep = index;
    renderNav();
    renderStep();
}

function nextStep() {
    if (currentStep < steps.length - 1) goToStep(currentStep + 1);
}

function prevStep() {
    if (currentStep > 0) goToStep(currentStep - 1);
}

// 現在のステップ（画面）を描画するメイン関数
// currentStep変数の値に応じて、適切な描画関数（renderStep0〜5）を呼び出します。
function renderStep() {
    const container = document.getElementById('editor-content');
    const rightPanel = document.getElementById('right-panel');
    container.innerHTML = '';

    // Toggle Right Panel visibility
    // Step 4: 紙資料は専用レイアウトなので非表示
    // Step 3: シーン管理(nodes)タブの時のみプレビュー表示
    const activeTab = window.step3ActiveTab || 'character';
    // シナリオ構築(Step 2)のシーン管理(nodes)タブの時のみプレビュー表示
    const showPreview = currentStep === 2 && activeTab === 'nodes';

    if (showPreview) {
        rightPanel.classList.remove('hidden');
    } else {
        rightPanel.classList.add('hidden');
    }

    updatePreview(); // For phone preview

    switch (currentStep) {
        case 0: renderStep1(container); break; // 到達目標 (旧Step 1)
        case 1: renderStep2(container); break; // 学びの評価 (旧Step 2)
        case 2: renderStep3(container); break; // シナリオ構築 (旧Step 3)
        case 3: renderPaperMaterials(container); break; // 紙資料作成 (旧Step 4)
        case 4: renderBuildScreen(container); break; // ビルド・出力 (旧Step 5)
    }

    // Always render Floating AI Button
    renderFloatingAIButton();
}

// --- ステップ別描画関数 ---

// ==========================================================================
// Step Rendering Functions (各ステップの描画)
// ==========================================================================

// Step 0: 基本設定 (プロジェクト名、作者名、ストーリー概要)
// プロジェクトのメタデータを入力する最初の画面です。
function renderStep0(container) {
    container.innerHTML = `
        <div class="max-w-2xl cyber-card p-8 rounded-lg shadow-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
            <div class="mb-6 flex items-center gap-2 text-cyber-cyan border-b border-slate-200 dark:border-slate-700 pb-2">
                <i data-lucide="file-text" class="w-5 h-5"></i>
                <h3 class="font-bold font-mono text-slate-800 dark:text-white">プロジェクト基本情報</h3>
            </div>
            <label class="block mb-6">
                <span class="cyber-label">プロジェクト名 (Project Title)</span>
                <input type="text" value="${projectData.meta.title}" placeholder="${placeholders.meta.title}" oninput="projectData.meta.title = this.value" class="cyber-input mt-1 block w-full rounded px-4 py-3 bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white">
            </label>
            <label class="block mb-4">
                <span class="cyber-label">作成者 (Author)</span>
                <input type="text" value="${projectData.meta.author}" placeholder="${placeholders.meta.author}" oninput="projectData.meta.author = this.value" class="cyber-input mt-1 block w-full rounded px-4 py-3 bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white">
            </label>
        </div>
    `;
    lucide.createIcons();
}

// Step 1: 到達目標
// 学習者の目標(Goal)を定義し、教育的意図を明確にします。
function renderStep1(container) {
    container.innerHTML = `
        <div class="h-full flex flex-col">
            <div class="cyber-card p-8 rounded-xl shadow-lg flex-1 flex flex-col border border-slate-200 dark:border-slate-700 bg-gradient-to-br from-white to-slate-50 dark:from-slate-900/80 dark:to-slate-900/60 relative overflow-hidden group">
                
                <!-- Background decoration -->
                <div class="absolute top-0 right-0 w-64 h-64 bg-green-500/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none group-hover:bg-green-500/10 transition duration-500"></div>

                <div class="relative z-10 flex flex-col h-full">
                    <h3 class="font-bold text-2xl mb-2 text-slate-800 dark:text-white flex items-center gap-3">
                        <div class="p-2 bg-green-100 dark:bg-green-900/30 rounded-lg text-green-600 dark:text-green-400">
                            <i data-lucide="flag" class="w-6 h-6"></i>
                        </div>
                        到達目標 (GOAL)
                    </h3>
                    
                    <p class="text-slate-500 dark:text-slate-400 mb-6 ml-1 leading-relaxed">
                        学習者がこのゲームを通じて「どうなってほしいか」を描きましょう。<br>
                        <span class="text-xs opacity-80">例：ペルソナという概念を理解し、実際にターゲットユーザー像を作成できるようになる。</span>
                    </p>

                    <div class="flex-1 relative">
                        <textarea 
                            class="w-full h-full rounded-xl p-6 text-lg bg-white dark:bg-slate-950 border-2 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-green-500 focus:ring-4 focus:ring-green-500/10 transition-all resize-none shadow-inner leading-relaxed placeholder:text-slate-300 dark:placeholder:text-slate-700" 
                            placeholder="ここに目標を入力してください...&#13;&#10;&#13;&#10;・知識として何を得る？&#13;&#10;・どんな行動ができるようになる？&#13;&#10;・どんな意識の変化が起きる？" 
                            oninput="projectData.goals.after = this.value">${projectData.goals.after}</textarea>
                        
                        <!-- Corner Accent -->
                        <div class="absolute bottom-4 right-4 text-xs text-slate-400 font-mono pointer-events-none">
                            GOAL SETTING
                        </div>
                    </div>
                </div>
            </div>
            
            <!-- Hint Box -->
            <div class="mt-4 p-4 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800/50 flex items-start gap-3">
                <i data-lucide="info" class="w-5 h-5 text-blue-500 mt-0.5 flex-shrink-0"></i>
                <div class="text-sm text-slate-600 dark:text-slate-300">
                    <strong class="font-bold text-blue-600 dark:text-blue-400">ポイント：</strong>
                    具体的で測定可能な目標にすると、後の「ミッション構築」や「評価」が作りやすくなります。
                </div>
            </div>
        </div>
    `;
    lucide.createIcons();
}

// Helper to load text file for Knowledge Base
// Helper to load text/PDF file for Knowledge Base
async function loadKnowledgeFile(input) {
    const file = input.files[0];
    if (!file) return;

    // Loading State
    const textarea = document.getElementById('knowledge-textarea');
    if (textarea) {
        textarea.disabled = true;
        textarea.value = "読み込み中...";
        textarea.classList.add('animate-pulse');
    }

    try {
        let text = "";

        if (file.type === "application/pdf") {
            // PDF Parsing
            const arrayBuffer = await file.arrayBuffer();
            const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

            let fullText = "";
            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const textContent = await page.getTextContent();
                const pageText = textContent.items.map(item => item.str).join(" ");
                fullText += `--- Page ${i} ---\n${pageText}\n\n`;
            }
            text = fullText;
        } else {
            // Text Parsing (Default)
            text = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = (e) => resolve(e.target.result);
                reader.onerror = (e) => reject(e);
                reader.readAsText(file);
            });
        }

        // Update Model & UI
        projectData.ice.knowledge = text;
        renderStep(); // Re-render to update textarea

        // Show success
        alert("ファイルを読み込みました");

    } catch (e) {
        console.error("File load error:", e);
        alert("ファイルの読み込みに失敗しました。\n" + e.message);
        if (textarea) {
            textarea.value = projectData.ice.knowledge || "";
            textarea.disabled = false;
            textarea.classList.remove('animate-pulse');
        }
    }
}


// Step 2: 学びの評価 (ICEモデル)
// ICEモデルに基づいて、学習目標を「基礎(Ideas)」「関連(Connections)」「応用(Extensions)」の3段階で具体化します。
// ここで入力されたデータは、AIによるシナリオ生成や評価ルーブリックの基礎となります。
function renderStep2(container) {
    // Updated Step 2: AI Assistant + Backward Design + Detailed Matrix
    const concepts = [
        { key: 'ideas', label: 'I：事実や用語を理解する', color: 'orange-400', borderColor: 'border-orange-500', desc: '誰かに聞かれたら、その言葉の意味や内容を正確に説明できますか？（基礎・知識）', p_q: placeholders.ice.i_q, p_goal: placeholders.ice.i_goal },
        { key: 'connections', label: 'C：知識同士をつなげる', color: 'cyber-cyan', borderColor: 'border-cyan-500', desc: '似ていること・違うことは何ですか？自分の体験とどう重なりますか？（関連・つながり）', p_q: placeholders.ice.c_q, p_goal: placeholders.ice.c_goal },
        { key: 'extensions', label: 'E：学んだことを現実に活かす', color: 'cyber-purple', borderColor: 'border-purple-500', desc: 'その知識を使って、具体的な問題を解決したり、新しい提案ができますか？（応用・活用）', p_q: placeholders.ice.e_q, p_goal: placeholders.ice.e_goal }
    ];

    const renderMatrixRows = () => {
        return projectData.ice.rubricMatrix.map((row, idx) => `
            <tr class="border-b border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800/50 transition">
                <td class="p-3 align-top w-32">
                    <input type="text" class="cyber-input w-full text-xs font-bold border-none bg-transparent focus:ring-0 px-0 text-slate-800 dark:text-slate-200" value="${row.category}" placeholder="${placeholders.rubric.cat}" onchange="updateMatrix(${idx}, 'category', this.value)">
                    <button onclick="removeMatrixRow(${idx})" class="text-xs text-red-500 dark:text-red-400 hover:text-red-400 dark:hover:text-red-300 mt-2 flex items-center gap-1 opacity-50 hover:opacity-100 transition"><i data-lucide="trash-2" class="w-3 h-3"></i> 削除</button>
                </td>
                <td class="p-3 align-top bg-orange-50 dark:bg-orange-900/10 border-l border-slate-200 dark:border-slate-800">
                    <textarea class="cyber-input w-full text-xs rounded p-2 h-20 bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400 focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white" placeholder="${placeholders.rubric.i}" onchange="updateMatrix(${idx}, 'i_text', this.value)">${row.i_text}</textarea>
                    <div class="flex items-center gap-1 mt-1 justify-end">
                        <span class="text-[10px] text-slate-500">点</span>
                        <input type="number" class="cyber-input w-12 text-xs rounded p-1 text-right bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400 focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white" value="${row.i_score}" onchange="updateMatrix(${idx}, 'i_score', this.value)">
                    </div>
                </td>
                <td class="p-3 align-top bg-cyan-50 dark:bg-cyan-900/10 border-l border-slate-200 dark:border-slate-800">
                    <textarea class="cyber-input w-full text-xs rounded p-2 h-20 bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white" placeholder="${placeholders.rubric.c}" onchange="updateMatrix(${idx}, 'c_text', this.value)">${row.c_text}</textarea>
                    <div class="flex items-center gap-1 mt-1 justify-end">
                        <span class="text-[10px] text-slate-500">点</span>
                        <input type="number" class="cyber-input w-12 text-xs rounded p-1 text-right bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white" value="${row.c_score}" onchange="updateMatrix(${idx}, 'c_score', this.value)">
                    </div>
                </td>
                <td class="p-3 align-top bg-purple-50 dark:bg-purple-900/10 border-l border-slate-200 dark:border-slate-800">
                    <textarea class="cyber-input w-full text-xs rounded p-2 h-20 bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-400 focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white" placeholder="${placeholders.rubric.e}" onchange="updateMatrix(${idx}, 'e_text', this.value)">${row.e_text}</textarea>
                    <div class="flex items-center gap-1 mt-1 justify-end">
                        <span class="text-[10px] text-slate-500">点</span>
                        <input type="number" class="cyber-input w-12 text-xs rounded p-1 text-right bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-400 focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white" value="${row.e_score}" onchange="updateMatrix(${idx}, 'e_score', this.value)">
                    </div>
                </td>
            </tr>
        `).join('');
    };

    const calculateTotalScore = () => {
        let i = 0, c = 0, e = 0;
        projectData.ice.rubricMatrix.forEach(row => {
            i += parseInt(row.i_score) || 0;
            c += parseInt(row.c_score) || 0;
            e += parseInt(row.e_score) || 0;
        });
        return { i, c, e, total: i + c + e };
    };

    container.innerHTML = `
        <div class="space-y-8 pb-10">
            <!-- AI Assistant Section -->
            <!-- Floating AI Button & Modal (Added via JS) -->
            <div id="ai-floating-container"></div>

            <section class="mb-12">
                <div class="flex justify-between items-end mb-4">
                    <div>
                        <h3 class="font-bold text-lg text-slate-700 dark:text-slate-200 flex items-center gap-2 font-mono">
                            <i data-lucide="table" class="text-cyber-cyan"></i> 1. 評価ルーブリック
                        </h3>
                        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">各評価項目に対して、I（基礎）・C（関連）・E（応用）の基準を設定してください</p>
                    </div>
                    <button onclick="addMatrixRow()" class="cyber-button-primary text-xs flex items-center gap-2">
                        <i data-lucide="plus"></i> 評価項目を追加
                    </button>
                </div>
                
                <!-- Improved Table -->
                <div class="cyber-card rounded-lg overflow-x-auto bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
                    <table class="w-full">
                        <thead>
                            <tr class="border-b-2 border-slate-200 dark:border-slate-700">
                                <th class="p-4 text-left w-40 bg-slate-100 dark:bg-slate-900/50">
                                    <span class="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">評価項目</span>
                                </th>
                                <th class="p-4 text-left bg-orange-50 dark:bg-orange-900/10 border-l border-slate-200 dark:border-slate-700 min-w-[200px]">
                                    <div class="flex items-center gap-3 whitespace-nowrap">
                                        <span class="w-6 h-6 rounded-full bg-orange-400 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">I</span>
                                        <div class="ml-1">
                                            <div class="font-bold text-orange-600 dark:text-orange-400 text-sm whitespace-nowrap">${concepts[2].label.substring(2)}</div>
                                            <div class="text-[10px] text-slate-500 font-normal">用語や事実を正確に理解しているか</div>
                                        </div>
                                    </div>
                                </th>
                                <th class="p-4 text-left bg-cyan-50 dark:bg-cyan-900/10 border-l border-slate-200 dark:border-slate-700 min-w-[200px]">
                                    <div class="flex items-center gap-3 whitespace-nowrap">
                                        <span class="w-6 h-6 rounded-full bg-cyan-500 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">C</span>
                                        <div class="ml-1">
                                            <div class="font-bold text-cyan-600 dark:text-cyan-400 text-sm whitespace-nowrap">${concepts[1].label.substring(2)}</div>
                                            <div class="text-[10px] text-slate-500 font-normal">概念同士を比較・関連付けできるか</div>
                                        </div>
                                    </div>
                                </th>
                                <th class="p-4 text-left bg-purple-50 dark:bg-purple-900/10 border-l border-slate-200 dark:border-slate-700 min-w-[200px]">
                                    <div class="flex items-center gap-3 whitespace-nowrap">
                                        <span class="w-6 h-6 rounded-full bg-purple-500 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">E</span>
                                        <div class="ml-1">
                                            <div class="font-bold text-purple-600 dark:text-purple-400 text-sm whitespace-nowrap">${concepts[0].label.substring(2)}</div>
                                            <div class="text-[10px] text-slate-500 font-normal">実際の文脈で応用できるか</div>
                                        </div>
                                    </div>
                                </th>
                                <th class="p-4 text-center w-20 bg-slate-100 dark:bg-slate-900/50 border-l border-slate-200 dark:border-slate-700">
                                    <span class="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">合計</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            ${projectData.ice.rubricMatrix.map((row, idx) => `
                            <tr class="border-b border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition">
                                <td class="p-4 align-top bg-slate-50/50 dark:bg-slate-900/30">
                                    <div class="flex items-center gap-2 mb-2">
                                        <span class="w-6 h-6 rounded-full bg-cyber-cyan/20 text-cyber-cyan text-xs font-bold flex items-center justify-center">${idx + 1}</span>
                                    </div>
                                    <input type="text" 
                                        class="w-full text-sm font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:border-transparent placeholder-slate-400" 
                                        value="${row.category}" 
                                        placeholder="例：定義と理解"
                                        onchange="updateMatrix(${idx}, 'category', this.value)">
                                    <button onclick="removeMatrixRow(${idx})" class="mt-2 text-xs text-red-500 hover:text-red-400 flex items-center gap-1 opacity-60 hover:opacity-100 transition">
                                        <i data-lucide="trash-2" class="w-3 h-3"></i> 削除
                                    </button>
                                </td>
                                <td class="p-4 align-top bg-orange-50/30 dark:bg-orange-900/5 border-l border-slate-200 dark:border-slate-700">
                                    <textarea 
                                        class="w-full h-32 text-sm rounded-lg p-3 border border-orange-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white resize-none focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent placeholder-slate-400" 
                                        placeholder="${placeholders.rubric.i}"
                                        onchange="updateMatrix(${idx}, 'i_text', this.value)">${row.i_text}</textarea>
                                    <div class="flex items-center gap-2 mt-2 justify-end">
                                        <input type="number" 
                                            class="w-16 text-center text-sm font-bold rounded-lg border border-orange-300 dark:border-orange-700 bg-white dark:bg-slate-800 text-orange-600 dark:text-orange-400 py-1 focus:outline-none focus:ring-2 focus:ring-orange-400" 
                                            value="${row.i_score}" 
                                            onchange="updateMatrix(${idx}, 'i_score', this.value)">
                                        <span class="text-xs text-slate-500">点</span>
                                    </div>
                                </td>
                                <td class="p-4 align-top bg-cyan-50/30 dark:bg-cyan-900/5 border-l border-slate-200 dark:border-slate-700">
                                    <textarea 
                                        class="w-full h-32 text-sm rounded-lg p-3 border border-cyan-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white resize-none focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:border-transparent placeholder-slate-400" 
                                        placeholder="${placeholders.rubric.c}"
                                        onchange="updateMatrix(${idx}, 'c_text', this.value)">${row.c_text}</textarea>
                                    <div class="flex items-center gap-2 mt-2 justify-end">
                                        <input type="number" 
                                            class="w-16 text-center text-sm font-bold rounded-lg border border-cyan-300 dark:border-cyan-700 bg-white dark:bg-slate-800 text-cyan-600 dark:text-cyan-400 py-1 focus:outline-none focus:ring-2 focus:ring-cyan-400" 
                                            value="${row.c_score}" 
                                            onchange="updateMatrix(${idx}, 'c_score', this.value)">
                                        <span class="text-xs text-slate-500">点</span>
                                    </div>
                                </td>
                                <td class="p-4 align-top bg-purple-50/30 dark:bg-purple-900/5 border-l border-slate-200 dark:border-slate-700">
                                    <textarea 
                                        class="w-full h-32 text-sm rounded-lg p-3 border border-purple-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white resize-none focus:outline-none focus:ring-2 focus:ring-purple-400 focus:border-transparent placeholder-slate-400" 
                                        placeholder="${placeholders.rubric.e}"
                                        onchange="updateMatrix(${idx}, 'e_text', this.value)">${row.e_text}</textarea>
                                    <div class="flex items-center gap-2 mt-2 justify-end">
                                        <input type="number" 
                                            class="w-16 text-center text-sm font-bold rounded-lg border border-purple-300 dark:border-purple-700 bg-white dark:bg-slate-800 text-purple-600 dark:text-purple-400 py-1 focus:outline-none focus:ring-2 focus:ring-purple-400" 
                                            value="${row.e_score}" 
                                            onchange="updateMatrix(${idx}, 'e_score', this.value)">
                                        <span class="text-xs text-slate-500">点</span>
                                    </div>
                                </td>
                                <td class="p-4 align-middle text-center bg-slate-50/50 dark:bg-slate-900/30 border-l border-slate-200 dark:border-slate-700">
                                    <div class="text-2xl font-bold text-cyber-cyan">${(parseInt(row.i_score) || 0) + (parseInt(row.c_score) || 0) + (parseInt(row.e_score) || 0)}</div>
                                    <div class="text-xs text-slate-500">点</div>
                                </td>
                            </tr>
                            `).join('')}
                            ${projectData.ice.rubricMatrix.length === 0 ? `
                            <tr>
                                <td colspan="5" class="p-12 text-center">
                                    <i data-lucide="plus-circle" class="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-4"></i>
                                    <p class="text-slate-500 dark:text-slate-400 mb-4">評価項目がありません</p>
                                    <button onclick="addMatrixRow()" class="cyber-button-primary text-sm">
                                        <i data-lucide="plus" class="w-4 h-4 inline mr-2"></i>最初の評価項目を追加
                                    </button>
                                </td>
                            </tr>
                            ` : ''}
                        </tbody>
                        <tfoot>
                             <tr class="bg-slate-100/50 dark:bg-slate-800/20 font-bold border-t-2 border-slate-200 dark:border-slate-700">
                                <td class="p-4 text-right">合計点</td>
                                <td class="p-4 text-center text-orange-600 dark:text-orange-400">${calculateTotalScore().i}</td>
                                <td class="p-4 text-center text-cyan-600 dark:text-cyan-400">${calculateTotalScore().c}</td>
                                <td class="p-4 text-center text-purple-600 dark:text-purple-400">${calculateTotalScore().e}</td>
                                <td class="p-4 text-center text-xl text-cyber-cyan">${calculateTotalScore().total}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </section>

            <section>
                <div class="flex justify-between items-end mb-4">
                    <div>
                        <h3 class="font-bold text-lg text-slate-700 dark:text-slate-200 flex items-center gap-2 font-mono">
                            <i data-lucide="compass" class="text-cyber-cyan"></i> 2. 理解確認の質問
                        </h3>
                        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1 ml-7">
                            自動反映された「具体的な目標」を、学習者が達成できたか判断するための「質問」に変換しましょう。<br>
                            「ルーブリックから自動生成」ボタンを使うと、AIが変換案を提案します。
                        </p>
                    </div>
                    <button onclick="generateQuestionsFromRubric()" class="cyber-button-secondary text-xs flex items-center gap-2 bg-gradient-to-r from-indigo-500 to-purple-600 border-none text-white hover:opacity-90 transition shadow-lg shadow-purple-500/20">
                        <i data-lucide="sparkles" class="w-4 h-4"></i> ルーブリックから自動生成
                    </button>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                    ${concepts.map((s, i) => `
                        <div class="cyber-card flex flex-col h-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 relative overflow-hidden transition-all hover:shadow-md hover:-translate-y-1 duration-300">
                            <!-- Top Decorator -->
                            <div class="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r ${s.color === 'cyber-purple' ? 'from-purple-500 to-purple-600' : (s.color === 'cyber-cyan' ? 'from-cyan-400 to-cyan-500' : 'from-orange-400 to-orange-500')}"></div>
                            
                            <!-- Header -->
                            <div class="p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                                <h4 class="font-bold text-lg mb-2 flex items-center gap-3 whitespace-nowrap overflow-visible ${s.color === 'cyber-purple' ? 'text-purple-600 dark:text-purple-400' : (s.color === 'cyber-cyan' ? 'text-cyan-600 dark:text-cyan-400' : 'text-orange-600 dark:text-orange-400')}">
                                    <span class="flex items-center justify-center w-8 h-8 rounded-full border-2 ${s.color === 'cyber-purple' ? 'border-purple-600 dark:border-purple-400' : (s.color === 'cyber-cyan' ? 'border-cyan-600 dark:border-cyan-400' : 'border-orange-600 dark:border-orange-400')} text-sm font-bold shrink-0 flex-shrink-0 bg-white dark:bg-slate-900">
                                        ${s.label.charAt(0)}
                                    </span>
                                    <span class="whitespace-nowrap flex-shrink-0 text-base">${s.label.substring(2)}</span>
                                </h4>
                                <p class="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 min-h-[2.5em]">${s.desc}</p>
                            </div>
                            
                            <!-- Content (Vertical Flow) -->
                            <div class="p-4 flex-1 flex flex-col gap-3">
                                <!-- Goal Section (Readonly) -->
                                <div class="relative group">
                                    <label class="cyber-label mb-1.5 flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
                                        <div class="flex items-center gap-1.5">
                                            <i data-lucide="target" class="w-3 h-3"></i> 具体的な目標
                                        </div>
                                        <span class="text-[9px] bg-slate-200 dark:bg-slate-700 px-1.5 py-px rounded text-slate-500 dark:text-slate-400">自動反映</span>
                                    </label>
                                    <div class="relative">
                                        <textarea 
                                            readonly
                                            class="cyber-input w-full rounded-lg p-3 text-xs h-24 resize-none bg-slate-100 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 focus:outline-none cursor-not-allowed leading-relaxed" 
                                            placeholder="${s.p_goal}" 
                                            id="input-goal-${s.key}">${projectData.ice[s.key].goal || ''}</textarea>
                                        <div class="absolute top-2 right-2 text-slate-300 dark:text-slate-600">
                                            <i data-lucide="lock" class="w-3 h-3"></i>
                                        </div>
                                    </div>
                                </div>

                                <!-- Arrow / Conversion Indicator -->
                                <div class="flex flex-col items-center justify-center -my-1 z-10 relative">
                                    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-full px-3 py-1 flex flex-col items-center shadow-sm transform translate-y-0.5">
                                        <span class="text-[9px] font-bold text-cyan-600 dark:text-cyan-400 mb-0.5 leading-none">
                                            質問に変換
                                        </span>
                                        <i data-lucide="arrow-down" class="w-4 h-4 text-cyan-500 dark:text-cyan-400"></i>
                                    </div>
                                    <div class="absolute top-1/2 w-full h-px bg-slate-200 dark:bg-slate-700 -z-10"></div>
                                </div>

                                <!-- Question Section (Editable) -->
                                <div class="flex-1 flex flex-col">
                                    <label class="cyber-label mb-1.5 flex items-center gap-1.5 text-xs ${s.color === 'cyber-purple' ? 'text-purple-600 dark:text-purple-400' : (s.color === 'cyber-cyan' ? 'text-cyan-600 dark:text-cyan-400' : 'text-orange-600 dark:text-orange-400')}">
                                        <i data-lucide="help-circle" class="w-3 h-3"></i> 判断力を確認する質問
                                    </label>
                                    <textarea 
                                        class="cyber-input w-full rounded-lg p-3 text-sm flex-1 min-h-[8rem] resize-none bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-${s.color === 'cyber-purple' ? 'purple' : (s.color === 'cyber-cyan' ? 'cyan' : 'orange')}-400 shadow-sm" 
                                        placeholder="${s.p_q}" 
                                        id="input-q-${s.key}"
                                        oninput="projectData.ice['${s.key}'].q = this.value">${projectData.ice[s.key].q || ''}</textarea>
                                </div>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </section>
            
            <section>
                <h3 class="font-bold text-lg text-slate-800 dark:text-slate-200 mb-4 flex items-center gap-2 font-mono">
                    <i data-lucide="book-open" class="text-cyber-cyan"></i> 学習ナレッジ (AI参照用資料)
                </h3>
                <div class="cyber-card p-4 rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
                    <p class="text-xs text-slate-500 dark:text-slate-400 mb-2">AIが会話や評価を行う際に参照する知識データ（定義、マニュアル、背景知識など）を入力してください。</p>
                    <div class="flex gap-2 mb-2">
                         <input type="file" id="knowledge-file-input" accept=".txt,.pdf" class="hidden" onchange="loadKnowledgeFile(this)">
                         <button onclick="document.getElementById('knowledge-file-input').click()" class="cyber-button-secondary text-xs flex items-center gap-2">
                            <i data-lucide="upload"></i> テキストファイルを読み込む
                         </button>
                    </div>
                    <textarea class="cyber-input w-full rounded px-3 py-2 text-xs h-40 mb-3 resize-none font-mono bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white" placeholder="例：
【ペルソナの定義】
ペルソナとは、製品やサービスの典型的なユーザー像のこと。実在する人物のように詳細なプロフィール（年齢、職業、価値観、行動パターンなど）を設定する。

【ターゲットとの違い】
ターゲットは「20代女性、会社員」のような属性（セグメント）を指すが、ペルソナは「田中花子、24歳、都内のIT企業勤務、趣味は...」のように個人の人格まで深く掘り下げる。" oninput="projectData.ice.knowledge = this.value">${projectData.ice.knowledge || ''}</textarea>
                </div>
            </section>
        </div>
    `;

    // Restore API Key if available in global var
    if (globalApiKey) {
        const keyInput = document.getElementById('global-api-key');
        if (keyInput) keyInput.value = globalApiKey;
    }

    lucide.createIcons();
}

// ==========================================================================
// AI Generation Functions (AIによる自動生成)
// ==========================================================================

// --- AI ICE GENERATION ---
// Gemini APIを使用して、学習テーマからICEモデル（基礎・関連・応用）のアイデアを生成します。
async function generateIceWithAI() {
    const topic = document.getElementById('ai-prompt-input').value;
    const apiKey = globalApiKey;

    if (!topic || !apiKey) {
        showToast('学習テーマとAPIキー(サイドバー)を入力してください', 'warning');
        return;
    }

    const overlay = document.getElementById('ai-loading-overlay');
    document.getElementById('loading-text').textContent = "設計データを生成中...";
    overlay.classList.remove('hidden');

    const prompt = `
        あなたは教育工学の専門家です。以下の「学習テーマ」に基づいて、ICEモデル（Ideas, Connections, Extensions）を用いた学習設計と評価ルーブリックを作成してください。
        
        学習テーマ: ${topic}

        以下のJSON形式のみを出力してください（マークダウン記法は含めないでください）。
        {
            "ice": {
                "ideas": { "q": "Iレベル(基礎知識)の理解確認の質問", "goal": "Iレベルの学習目標" },
                "connections": { "q": "Cレベル(関連付け)の理解確認の質問", "goal": "Cレベルの学習目標" },
                "extensions": { "q": "Eレベル(応用・活用)の理解確認の質問", "goal": "Eレベルの学習目標" },
                "rubricMatrix": [
                    {
                        "category": "評価項目1 (例: 理解度)",
                        "i_text": "Iレベルの評価基準", "i_score": 10,
                        "c_text": "Cレベルの評価基準", "c_score": 10,
                        "e_text": "Eレベルの評価基準", "e_score": 10
                    },
                    {
                        "category": "評価項目2 (例: 思考力)",
                        "i_text": "...", "i_score": 10,
                        "c_text": "...", "c_score": 10,
                        "e_text": "...", "e_score": 10
                    }
                ]
            }
        }
    `;

    try {
        const modelName = projectData.gameSettings?.geminiModel || 'gemini-2.5-flash';
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ role: "user", parts: [{ text: prompt }] }]
            })
        });

        const data = await response.json();
        if (data.error) throw new Error(data.error.message);

        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        const jsonStr = text.replace(/```json/g, '').replace(/```/g, '').trim();
        const result = JSON.parse(jsonStr);

        // Update Data
        if (result.ice) {
            projectData.ice = result.ice;
            renderStep(); // Re-render to show new data
            showToast('設計が完了しました！内容を確認・調整してください。', 'success');
            closeAIModal();
        } else {
            throw new Error("Invalid format received");
        }

    } catch (e) {
        showToast('生成エラー: ' + e.message, 'error');
    } finally {
        overlay.classList.add('hidden');
    }
}


function addMatrixRow() {
    projectData.ice.rubricMatrix.push({ category: "", i_text: "", i_score: 0, c_text: "", c_score: 0, e_text: "", e_score: 0 });
    renderStep();
}

// Helper to sync rubric text to goal fields
function syncRubricToGoals() {
    const matrix = projectData.ice.rubricMatrix;

    // Helper to aggregate text
    const aggregate = (key) => matrix.map(r => r[key]).filter(t => t && t.trim() !== '').join('\n');

    // Sync only if there is content (optional: or always sync to clear if empty)
    // Here we always sync to ensure "realtime" feeling
    const iText = aggregate('i_text');
    const cText = aggregate('c_text');
    const eText = aggregate('e_text');

    // Update Model
    projectData.ice.ideas.goal = iText;
    projectData.ice.connections.goal = cText;
    projectData.ice.extensions.goal = eText;

    // Update DOM (if elements exist)
    const iEl = document.getElementById('input-goal-ideas');
    if (iEl) iEl.value = iText;

    const cEl = document.getElementById('input-goal-connections');
    if (cEl) cEl.value = cText;

    const eEl = document.getElementById('input-goal-extensions');
    if (eEl) eEl.value = eText;
}

function removeMatrixRow(idx) {
    if (confirm("この行を削除しますか？")) {
        projectData.ice.rubricMatrix.splice(idx, 1);
        syncRubricToGoals(); // Sync on remove
        renderStep();
    }
}

function updateMatrix(idx, key, val) {
    projectData.ice.rubricMatrix[idx][key] = val;
    // Sync if the updated key is one of the text fields
    if (['i_text', 'c_text', 'e_text'].includes(key)) {
        syncRubricToGoals();
    }
}

// --- STEP 3: Dramatic Mission Builder ---
// ==========================================================================
// Step 3: Scenario Builder (シナリオ構築)
// ==========================================================================
// キャラクター設定、ミッション作成、そしてゲームフロー（ノード）の編集を行う中核機能です。
// タブ切り替えにより、複数の設定画面を行き来します。
function renderStep3(container) {
    const char = projectData.character;
    const missions = projectData.missions;
    const selectedMission = missions.find(m => m.id === selectedMissionId) || missions[0];
    const apiKeyVal = globalApiKey || "";

    // Tab state
    const activeTab = window.step3ActiveTab || 'character';

    // Progress calculation for each section
    const charProgress = [char.name, char.personality, char.role, char.location].filter(Boolean).length;
    const charTotal = 4;
    const missionProgress = missions.filter(m => m.name && m.situation).length;
    const missionTotal = missions.length || 1;
    const nodeProgress = projectData.nodes?.length || 0;

    // Step definitions with progress (3 tabs: character, missions, nodes)
    const steps = [
        {
            id: 'character',
            icon: 'user',
            label: 'キャラクター設定',
            desc: 'ゲーム内で登場するヒロインの設定',
            color: 'cyber-cyan',
            colorClass: 'text-cyber-cyan border-cyber-cyan bg-cyber-cyan/5',
            progress: charProgress,
            total: charTotal,
            hint: char.name ? `👤 ${char.name}` : '未設定'
        },
        {
            id: 'missions',
            icon: 'book-open',
            label: 'ミッション作成',
            desc: '学習内容をミステリー要素に変換',
            color: 'cyber-purple',
            colorClass: 'text-cyber-purple border-cyber-purple bg-cyber-purple/5',
            progress: missionProgress,
            total: missionTotal,
            hint: missionProgress > 0 ? `🎯 ${missionProgress}件設定済み` : '未設定'
        },
        {
            id: 'nodes',
            icon: 'git-branch',
            label: 'シーン管理',
            desc: 'ゲームの画面遷移とシナリオフロー',
            color: 'green-400',
            colorClass: 'text-green-400 border-green-400 bg-green-400/5',
            progress: nodeProgress,
            total: Math.max(nodeProgress, 1),
            hint: nodeProgress > 0 ? `🎬 ${nodeProgress}シーン` : '未作成'
        }
    ];
    // Collapsed state - default to expanded first time, then remember preference
    const isCollapsed = window.step3CardsCollapsed ?? false;

    container.innerHTML = `
        <div class="flex flex-col h-full gap-2">
            <!-- Collapsible Header -->
            <div class="flex items-center gap-3 px-2 py-1 bg-slate-100 dark:bg-slate-900/50 rounded-lg">
                <button onclick="toggleStep3Cards()" class="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400 hover:text-cyan-500 transition px-2 py-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800">
                    <i data-lucide="${isCollapsed ? 'chevron-down' : 'chevron-up'}" class="w-4 h-4"></i>
                    <span class="font-mono text-xs">${isCollapsed ? '展開' : '折りたたむ'}</span>
                </button>
                
                <!-- Collapsed Mini Nav (shown when collapsed) -->
                ${isCollapsed ? `
                <div class="flex items-center gap-1 flex-1">
                    ${steps.map((step, idx) => {
        const isActive = activeTab === step.id;
        return `
                            <button onclick="switchStep3Tab('${step.id}')" 
                                class="flex items-center gap-1 px-2 py-1 rounded text-xs font-bold transition-all
                                    ${isActive
                ? 'bg-cyan-500 text-white shadow'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'}">
                                <span class="w-4 h-4 rounded-full ${isActive ? 'bg-white/30' : 'bg-slate-300 dark:bg-slate-600'} text-[10px] flex items-center justify-center">${idx + 1}</span>
                                <span>${step.label}</span>
                            </button>
                        `;
    }).join('')}
                </div>
                ` : '<div class="flex-1"></div>'}
                
                <!-- Quick Actions -->
            </div>
            
            <!-- Step Overview Cards (collapsible) -->
            ${!isCollapsed ? `
            <div class="grid grid-cols-3 gap-3 p-4 bg-gradient-to-r from-slate-100 to-slate-50 dark:from-slate-900 dark:to-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 animate-fadeIn">
                ${steps.map((step, idx) => {
        const isActive = activeTab === step.id;
        const cardClass = isActive
            ? step.colorClass + ' shadow-lg'
            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 hover:border-slate-300 dark:hover:border-slate-600 hover:shadow-md';
        const badgeClass = isActive ? 'bg-cyan-500' : 'bg-slate-400 dark:bg-slate-600';
        const iconClass = isActive ? '' : 'text-slate-400';
        const labelClass = isActive ? '' : 'text-slate-700 dark:text-slate-300';
        const hintClass = step.progress > 0 ? 'text-cyan-500' : 'text-slate-400';
        const progressWidth = Math.round((step.progress / step.total) * 100);

        return `
                        <button onclick="switchStep3Tab('${step.id}')" 
                            class="relative p-4 rounded-xl border-2 transition-all text-left group ${cardClass}">
                            
                            <div class="absolute -top-2 -left-2 w-6 h-6 rounded-full ${badgeClass} text-white text-xs font-bold flex items-center justify-center shadow-md">
                                ${idx + 1}
                            </div>
                            
                            <div class="flex items-center gap-2 mb-2">
                                <i data-lucide="${step.icon}" class="w-5 h-5 ${iconClass}"></i>
                                <span class="font-bold text-sm ${labelClass}">${step.label}</span>
                            </div>
                            
                            <p class="text-[10px] text-slate-500 dark:text-slate-400 mb-3 line-clamp-2">${step.desc}</p>
                            
                            <div class="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden mb-2">
                                <div class="h-full bg-cyan-500 transition-all duration-300" style="width: ${progressWidth}%"></div>
                            </div>
                            
                            <div class="text-[10px] ${hintClass} font-mono truncate">
                                ${step.hint}
                            </div>
                        </button>
                    `;
    }).join('')}
            </div>
            ` : ''}

            <!-- Tab Content -->
            <div class="flex-1 overflow-y-auto scrollbar-thin">
                ${activeTab === 'character' ? renderCharacterTab(char) : ''}
                ${activeTab === 'missions' ? renderMissionsTab(missions, selectedMission, apiKeyVal) : ''}
                ${activeTab === 'nodes' ? renderNodesTab() : ''}
            </div>
        </div>
    `;
    lucide.createIcons();
}

function toggleStep3Cards() {
    window.step3CardsCollapsed = !window.step3CardsCollapsed;
    renderStep();
}

function switchStep3Tab(tab) {
    window.step3ActiveTab = tab;
    renderStep();
}

// --- Character Settings Tab ---
// キャラクター選択モード: 'template' または 'custom'
window.charSelectionMode = window.charSelectionMode || 'template';

function renderCharacterTab(char) {
    const mode = window.charSelectionMode;
    const hasCharacter = char.name && char.name.trim() !== '';

    // 既にキャラが設定されている場合は編集モードを表示
    if (hasCharacter) {
        return renderCharacterEditMode(char);
    }

    return `
        <div class="space-y-4 pb-8">
            <!-- Mode Tabs -->
            <div class="flex gap-2 mb-6">
                <button onclick="setCharSelectionMode('template')" 
                    class="flex-1 py-3 px-4 rounded-lg font-bold text-sm transition flex items-center justify-center gap-2 ${mode === 'template'
            ? 'bg-cyber-purple text-white shadow-lg'
            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'}">
                    <i data-lucide="users" class="w-4 h-4"></i>
                    テンプレートから選ぶ
                </button>
                <button onclick="setCharSelectionMode('custom')" 
                    class="flex-1 py-3 px-4 rounded-lg font-bold text-sm transition flex items-center justify-center gap-2 ${mode === 'custom'
            ? 'bg-cyber-cyan text-white shadow-lg'
            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'}">
                    <i data-lucide="plus-circle" class="w-4 h-4"></i>
                    オリジナルを作成
                </button>
            </div>
            
            ${mode === 'template' ? renderTemplateGrid() : renderCustomCharacterForm(char)}
        </div>
    `;
}

function setCharSelectionMode(mode) {
    window.charSelectionMode = mode;
    renderStep();
}

// テンプレートキャラクターグリッド
function renderTemplateGrid() {
    return `
        <div class="grid grid-cols-6 gap-2">
            ${templateCharacters.slice(0, 5).map(tc => `
                <div onclick="openCharacterModal('${tc.id}')" 
                    class="group cursor-pointer cyber-card rounded-lg overflow-hidden bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 hover:border-cyber-purple hover:shadow-lg transition-all duration-300 transform hover:-translate-y-0.5">
                    <!-- Image -->
                    <div class="aspect-square bg-gradient-to-br ${tc.color} flex items-center justify-center relative overflow-hidden">
                        ${tc.icon
            ? `<img src="${tc.icon}" class="w-full h-full object-cover">`
            : `<div class="text-center text-white/80">
                                <span class="text-3xl font-bold">${tc.name.charAt(0)}</span>
                            </div>`
        }
                        <!-- Overlay on hover -->
                        <div class="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <span class="text-white font-bold text-xs">詳細</span>
                        </div>
                    </div>
                    <!-- Info -->
                    <div class="p-2 text-center">
                        <div class="font-bold text-sm text-slate-800 dark:text-white">${tc.name}</div>
                        <div class="text-[10px] text-slate-500 truncate">${tc.role}</div>
                    </div>
                </div>
            `).join('')}
            
            <!-- オリジナル作成カード -->
            <div onclick="setCharSelectionMode('custom')" 
                class="group cursor-pointer cyber-card rounded-lg overflow-hidden bg-white dark:bg-slate-900/60 border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-cyber-cyan transition-all duration-300">
                <div class="aspect-square flex items-center justify-center bg-slate-50 dark:bg-slate-800/50">
                    <div class="text-center">
                        <div class="w-10 h-10 mx-auto mb-2 rounded-full bg-cyber-cyan/10 flex items-center justify-center group-hover:bg-cyber-cyan/20 transition">
                            <i data-lucide="plus" class="w-5 h-5 text-cyber-cyan"></i>
                        </div>
                        <span class="text-xs font-bold text-slate-500">オリジナル</span>
                    </div>
                </div>
                <div class="p-2 text-center">
                    <div class="font-bold text-sm text-slate-500 dark:text-slate-400">新規作成</div>
                </div>
            </div>
        </div>
        

    `;
}

// オリジナルキャラクター作成フォーム
function renderCustomCharacterForm(char) {
    return `
        <div class="space-y-4">
            <!-- Quick Fields -->
            <div class="cyber-card rounded-xl p-6 bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
                <h3 class="font-bold text-slate-800 dark:text-white mb-4 flex items-center gap-2">
                    <i data-lucide="user-plus" class="w-5 h-5 text-cyber-cyan"></i>
                    基本情報
                </h3>
                
                <!-- Profile Image Upload (Optional, reused from edit mode logic if needed, but keeping simple for now or adding basic upload) -->
                <div class="mb-6 flex justify-center">
                    <div class="relative group cursor-pointer" onclick="document.getElementById('custom-char-icon-input').click()">
                        <div class="w-24 h-24 rounded-full bg-slate-100 dark:bg-slate-800 border-2 border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center overflow-hidden hover:border-cyber-cyan transition-colors">
                            ${char.icon
            ? `<img src="${char.icon}" class="w-full h-full object-cover">`
            : `<i data-lucide="image-plus" class="w-8 h-8 text-slate-400"></i>`}
                        </div>
                        <input type="file" id="custom-char-icon-input" accept="image/*" class="hidden" 
                            onchange="const file = this.files[0]; if(file){ const reader = new FileReader(); reader.onload = (e) => { projectData.character.icon = e.target.result; renderStep(); }; reader.readAsDataURL(file); }">
                    </div>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label class="cyber-label">名前 *</label>
                        <input type="text" value="${char.name || ''}" placeholder="${placeholders.character.name}" 
                            oninput="projectData.character.name = this.value"
                            class="cyber-input w-full rounded px-3 py-2 text-sm bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white">
                    </div>
                    <div>
                        <label class="cyber-label">読み方</label>
                        <input type="text" value="${char.nameReading || ''}" placeholder="${placeholders.character.nameReading}" 
                            oninput="projectData.character.nameReading = this.value"
                            class="cyber-input w-full rounded px-3 py-2 text-sm bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white">
                    </div>
                    <div>
                        <label class="cyber-label">年齢</label>
                        <input type="text" value="${char.age || ''}" placeholder="${placeholders.character.age}" 
                            oninput="projectData.character.age = this.value"
                            class="cyber-input w-full rounded px-3 py-2 text-sm bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white">
                    </div>
                    <div>
                        <label class="cyber-label">役割</label>
                        <input type="text" value="${char.role || ''}" placeholder="${placeholders.character.role}" 
                            oninput="projectData.character.role = this.value"
                            class="cyber-input w-full rounded px-3 py-2 text-sm bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white">
                    </div>
                </div>

                <div class="space-y-4 mt-4">
                     <div>
                        <label class="cyber-label">所在</label>
                        <textarea rows="2" placeholder="${placeholders.character.location}" 
                            oninput="projectData.character.location = this.value"
                            class="cyber-input w-full rounded px-3 py-2 text-sm bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white">${char.location || ''}</textarea>
                    </div>
                    <div>
                        <label class="cyber-label">外見</label>
                        <textarea rows="2" placeholder="${placeholders.character.appearance}" 
                            oninput="projectData.character.appearance = this.value"
                            class="cyber-input w-full rounded px-3 py-2 text-sm bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white">${char.appearance || ''}</textarea>
                    </div>
                    <div>
                        <label class="cyber-label">性格</label>
                        <textarea rows="2" placeholder="${placeholders.character.personality}" 
                            oninput="projectData.character.personality = this.value"
                            class="cyber-input w-full rounded px-3 py-2 text-sm bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white">${char.personality || ''}</textarea>
                    </div>
                    <div>
                        <label class="cyber-label">特徴</label>
                        <textarea rows="2" placeholder="${placeholders.character.specialTrait}" 
                            oninput="projectData.character.specialTrait = this.value"
                            class="cyber-input w-full rounded px-3 py-2 text-sm bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white">${char.specialTrait || ''}</textarea>
                    </div>
                    <div>
                        <label class="cyber-label">詳細 (バックストーリーなど)</label>
                        <textarea rows="3" placeholder="${placeholders.character.backstory}" 
                            oninput="projectData.character.backstory = this.value"
                            class="cyber-input w-full rounded px-3 py-2 text-sm bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white">${char.backstory || ''}</textarea>
                    </div>
                </div>
            </div>
        </div>
    `;
}

// キャラクター編集モード（選択後）
function renderCharacterEditMode(char) {
    const profileFields = [
        { key: 'name', label: '名前', placeholder: placeholders.character.name },
        { key: 'nameReading', label: '読み方', placeholder: placeholders.character.nameReading },
        { key: 'age', label: '年齢', placeholder: placeholders.character.age },
        { key: 'role', label: '役割', placeholder: placeholders.character.role },
        { key: 'location', label: '所在', placeholder: placeholders.character.location, type: 'textarea' },
        { key: 'appearance', label: '外見', placeholder: placeholders.character.appearance, type: 'textarea' },
        { key: 'personality', label: '性格', placeholder: placeholders.character.personality, type: 'textarea' },
        { key: 'specialTrait', label: '特徴', placeholder: placeholders.character.specialTrait, type: 'textarea' },
        { key: 'backstory', label: '詳細', placeholder: placeholders.character.backstory, type: 'textarea', rows: 3 }
    ];

    return `
        <div class="space-y-4 pb-8">
            <!-- Change Character Button -->
            <div class="flex justify-end">
                <button onclick="clearCharacter()" class="text-sm text-slate-500 hover:text-red-500 transition flex items-center gap-1">
                    <i data-lucide="refresh-cw" class="w-4 h-4"></i>
                    キャラクターを変更
                </button>
            </div>
            
            <!-- Character Profile Card -->
            <div class="cyber-card rounded-xl overflow-hidden bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 shadow-lg">
                <!-- Header -->
                <div class="bg-gradient-to-r from-cyber-purple/20 to-cyber-cyan/20 px-6 py-3 border-b border-slate-200 dark:border-slate-700">
                    <div class="flex items-center gap-2">
                        <i data-lucide="user" class="w-5 h-5 text-cyber-purple"></i>
                        <span class="font-bold text-slate-800 dark:text-white font-mono">キャラクター設定資料</span>
                    </div>
                </div>
                
                <!-- Content: Image Left + Table Right -->
                <div class="flex">
                    <!-- Left: Character Image -->
                    <div class="w-48 p-6 bg-gradient-to-b from-slate-100 to-slate-50 dark:from-slate-800 dark:to-slate-900 flex flex-col items-center justify-start border-r border-slate-200 dark:border-slate-700">
                        <label class="cursor-pointer block group">
                            <input type="file" accept="image/*" class="hidden" onchange="handleCharacterImageUpload(event)">
                            <div class="relative">
                                ${char.icon
            ? `<img src="${char.icon}" class="w-32 h-32 rounded-xl object-cover border-4 border-cyber-purple/30 shadow-lg group-hover:border-cyber-purple transition">`
            : `<div class="w-32 h-32 rounded-xl bg-gradient-to-br from-cyber-purple/20 to-cyber-cyan/20 flex items-center justify-center border-4 border-dashed border-slate-300 dark:border-slate-600 group-hover:border-cyber-purple transition">
                                        <div class="text-center">
                                            <i data-lucide="image-plus" class="w-10 h-10 text-slate-400 mx-auto mb-2"></i>
                                            <span class="text-xs text-slate-500">画像を追加</span>
                                        </div>
                                    </div>`
        }
                                <div class="absolute inset-0 bg-black/50 rounded-xl flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                    <i data-lucide="upload" class="w-6 h-6 text-white"></i>
                                </div>
                            </div>
                        </label>
                        <div class="mt-4 text-center">
                            <div class="text-lg font-bold text-slate-800 dark:text-white">${char.name || '名前未設定'}</div>
                            <div class="text-xs text-slate-500">${char.role || '役割未設定'}</div>
                        </div>
                    </div>
                    
                    <!-- Right: Profile Table -->
                    <div class="flex-1">
                        <table class="w-full">
                            <tbody>
                                ${profileFields.map((field, idx) => {
            const isTextarea = field.type === 'textarea';
            const rowClass = idx % 2 === 0
                ? 'bg-white dark:bg-slate-900/30'
                : 'bg-slate-50 dark:bg-slate-900/60';
            const value = char[field.key] || '';

            return `
                                        <tr class="${rowClass} border-b border-slate-200 dark:border-slate-700 last:border-b-0">
                                            <td class="w-20 px-4 py-3 text-sm font-bold text-slate-600 dark:text-slate-400 bg-slate-100/50 dark:bg-slate-800/50 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap">
                                                ${field.label}
                                            </td>
                                            <td class="px-4 py-2">
                                                ${isTextarea
                    ? `<textarea 
                                                        class="w-full bg-transparent border-none text-sm text-slate-800 dark:text-white resize-none focus:outline-none focus:ring-0 placeholder-slate-400" 
                                                        rows="${field.rows || 2}"
                                                        placeholder="${field.placeholder}"
                                                        oninput="projectData.character['${field.key}'] = this.value">${value}</textarea>`
                    : `<input type="text" 
                                                        class="w-full bg-transparent border-none text-sm text-slate-800 dark:text-white focus:outline-none focus:ring-0 placeholder-slate-400" 
                                                        value="${value}"
                                                        placeholder="${field.placeholder}"
                                                        oninput="projectData.character['${field.key}'] = this.value">`
                }
                                            </td>
                                        </tr>
                                    `;
        }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    `;
}

// モーダル表示
function openCharacterModal(id) {
    const tc = templateCharacters.find(c => c.id === id);
    if (!tc) return;

    const modal = document.getElementById('character-modal');
    const content = document.getElementById('character-modal-content');

    content.innerHTML = `
        <!-- Header with close -->
        <!-- Header with close -->
        <div class="relative">
            <div class="h-24 bg-gradient-to-br ${tc.color}"></div>
            <div class="absolute -bottom-10 left-6 w-20 h-20 rounded-full border-4 border-white dark:border-slate-800 shadow-md bg-white dark:bg-slate-800 overflow-hidden flex items-center justify-center">
                 ${tc.icon
            ? `<img src="${tc.icon}" class="w-full h-full object-cover">`
            : `<span class="text-3xl font-bold text-slate-300">${tc.name.charAt(0)}</span>`
        }
            </div>
            <button onclick="closeCharacterModal()" class="absolute top-3 right-3 w-7 h-7 rounded-full bg-black/20 text-white flex items-center justify-center hover:bg-black/40 transition">
                <i data-lucide="x" class="w-4 h-4"></i>
            </button>
        </div>
        
        <!-- Info -->
        <div class="p-5 pt-12">
            <h3 class="text-xl font-bold text-slate-800 dark:text-white">${tc.name}</h3>
            <p class="text-sm text-slate-500 mb-3">${tc.role} / ${tc.age}</p>
            
            <!-- 性格 -->
            <div class="mb-3">
                <div class="text-xs font-bold text-cyber-purple mb-1 flex items-center gap-1">
                    <i data-lucide="heart" class="w-3 h-3"></i> 性格
                </div>
                <p class="text-sm text-slate-600 dark:text-slate-300">${tc.personality}</p>
            </div>
            
            <!-- 特徴 -->
            <div class="mb-4">
                <div class="text-xs font-bold text-cyber-cyan mb-1 flex items-center gap-1">
                    <i data-lucide="sparkles" class="w-3 h-3"></i> 特徴
                </div>
                <p class="text-sm text-slate-600 dark:text-slate-300">${tc.specialTrait}</p>
            </div>
            
            <button onclick="selectTemplateCharacter('${tc.id}')" 
                class="w-full py-3 px-4 bg-cyber-purple text-white font-bold rounded-lg hover:bg-purple-500 transition flex items-center justify-center gap-2">
                <i data-lucide="check" class="w-4 h-4"></i>
                このキャラを使う
            </button>
        </div>
    `;

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    lucide.createIcons();
}

function closeCharacterModal() {
    const modal = document.getElementById('character-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function selectTemplateCharacter(id) {
    const tc = templateCharacters.find(c => c.id === id);
    if (!tc) return;

    // Copy template to projectData.character
    projectData.character = {
        name: tc.name,
        nameReading: tc.nameReading,
        age: tc.age,
        role: tc.role,
        icon: tc.icon,
        personality: tc.personality,
        location: tc.location,
        appearance: tc.appearance,
        specialTrait: tc.specialTrait,
        backstory: tc.backstory
    };

    closeCharacterModal();
    renderStep();
    renderNav();
}

function clearCharacter() {
    if (confirm('現在のキャラクター設定をクリアして、選択画面に戻りますか？')) {
        projectData.character = {
            name: '', nameReading: '', age: '', role: '',
            icon: '', personality: '', location: '',
            appearance: '', specialTrait: '', backstory: ''
        };
        renderStep();
        renderNav();
    }
}

// --- Missions Tab ---
// --- Missions Tab ---
function renderMissionsTab(missions, selectedMission, apiKeyVal) {
    const levelConfig = {
        'I': { color: 'orange', gradient: 'from-orange-500 to-amber-600', bg: 'orange-500/10', border: 'orange-500/30' },
        'C': { color: 'cyan', gradient: 'from-cyan-500 to-blue-600', bg: 'cyan-500/10', border: 'cyan-500/30' },
        'E': { color: 'purple', gradient: 'from-purple-500 to-pink-600', bg: 'purple-500/10', border: 'purple-500/30' }
    };

    return `
        <div class="space-y-6 pb-8">
            <!-- Header -->
            <div class="mb-8">
                <h3 class="font-bold text-lg text-slate-800 dark:text-slate-200 flex items-center gap-2 font-mono mb-2">
                    <i data-lucide="book-open" class="text-cyber-cyan"></i> ミッション作成
                </h3>
                <p class="text-xs text-slate-500 dark:text-slate-400 ml-1">
                    学習内容を「ミステリーの種（謎や物語）」に変換・作成しましょう。<br>
                    考えに行き詰まったら、右下のAIボタンでアイデア出しをサポートします。
                </p>
            </div>

            <!-- Mission Flow (Step Cards) -->
            <div class="px-2">
                <div class="flex items-center gap-4 overflow-x-auto pb-8 pt-2 px-2 scrollbar-thin">
                    ${missions.map((m, idx) => {
        const lc = levelConfig[m.iceLevel] || levelConfig['I'];
        const isLast = idx === missions.length - 1;

        // Progress calculation for card mini-bar
        const fields = ['situation', 'characterSOS', 'advisorAction', 'successResponse', 'learningKeyword'];
        const filled = fields.filter(f => m[f]).length;
        const progress = (filled / fields.length) * 100;

        return `
                            <!-- Mission Card -->
                            <div onclick="openMissionModal('${m.id}')" 
                                class="flex-shrink-0 w-48 group cursor-pointer relative transition-all duration-300 hover:scale-105 hover:-translate-y-1">
                                
                                <!-- Step Number Badge -->
                                <div class="absolute -top-3 -left-2 z-10 w-8 h-8 rounded-full bg-slate-800 border-2 border-slate-600 text-white font-bold flex items-center justify-center shadow-lg text-sm">
                                    ${idx + 1}
                                </div>

                                <div class="rounded-xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-md group-hover:shadow-xl group-hover:border-${lc.color}-500/50 transition-all">
                                    <!-- Header -->
                                    <div class="bg-gradient-to-r from-slate-700 to-slate-800 p-3 text-center relative overflow-hidden">
                                        <div class="relative z-10">
                                            <span class="text-3xl font-bold text-white tracking-widest text-opacity-30">#${idx + 1}</span>
                                            <div class="text-[10px] text-white/90 font-bold uppercase tracking-wider">
                                                STORY FILE
                                            </div>
                                        </div>
                                    </div>
                                    
                                    <!-- Body -->
                                    <div class="p-4 space-y-3">
                                        <div>
                                            <div class="text-[10px] text-slate-400 font-bold mb-1">NAME</div>
                                            <div class="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                                                ${m.name || '（未設定）'}
                                            </div>
                                        </div>
                                        
                                        <div>
                                            <div class="text-[10px] text-slate-400 font-bold mb-1">SITUATION</div>
                                            <p class="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-3 h-[45px] leading-relaxed">
                                                ${m.situation || '状況が設定されていません。クリックして編集してください。'}
                                            </p>
                                        </div>
                                        
                                        <!-- Progress Bar -->
                                        <div class="mt-2">
                                            <div class="flex justify-between text-[10px] text-slate-400 mb-1">
                                                <span>進捗</span>
                                                <span>${Math.round(progress)}%</span>
                                            </div>
                                            <div class="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                                <div class="h-full bg-${lc.color}-500 transition-all" style="width: ${progress}%"></div>
                                            </div>
                                        </div>
                                    </div>
                                    
                                    <!-- Hover Action -->
                                    <div class="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity backdrop-blur-[1px] rounded-xl">
                                        <div class="bg-white text-slate-900 px-4 py-2 rounded-full font-bold text-xs flex items-center gap-2 transform translate-y-2 group-hover:translate-y-0 transition-transform">
                                            <i data-lucide="edit-3" class="w-4 h-4"></i>
                                            編集する
                                        </div>
                                    </div>
                                </div>
                            </div>
                            
                            <!-- Arrow Connector -->
                            <div class="flex-shrink-0 text-slate-300 dark:text-slate-600">
                                <i data-lucide="chevron-right" class="w-6 h-6"></i>
                            </div>
                        `;
    }).join('')}
                    
                    <!-- Add Button -->
                    <button onclick="addMission()" class="flex-shrink-0 w-32 h-32 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-cyber-cyan hover:bg-cyber-cyan/5 transition flex flex-col items-center justify-center gap-2 group">
                        <div class="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center group-hover:bg-cyber-cyan group-hover:text-white transition">
                            <i data-lucide="plus" class="w-6 h-6 text-slate-400 group-hover:text-white"></i>
                        </div>
                        <span class="text-xs font-bold text-slate-500 dark:text-slate-400 group-hover:text-cyber-cyan">フェーズ追加</span>
                    </button>
                    
                    <!-- Spacing -->
                    <div class="w-8"></div>
                </div>
            </div>

            <!-- Empty State Helper (if no missions) -->
            ${missions.length === 0 ? `
                <div class="text-center p-8 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                    <p class="text-slate-500 mb-4">ミッションがまだありません。「AI自動生成」または「追加」ボタンから作成してください。</p>
                </div>
            ` : ''}
        </div>


    `;
}

// --- Mission Modal Functions ---

function openMissionModal(id) {
    const mission = projectData.missions.find(m => m.id === id);
    if (!mission) return;

    const modal = document.getElementById('mission-modal');
    const content = document.getElementById('mission-modal-content');

    // Render content
    content.innerHTML = renderMissionModalContent(mission);

    // Show modal
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    lucide.createIcons();
}

function closeMissionModal() {
    const modal = document.getElementById('mission-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    renderStep(); // Update main view
}

// --- Click-to-Edit Helpers ---
function enableMissionEdit(mid, field) {
    const viewEl = document.getElementById(`view-${mid}-${field}`);
    const editEl = document.getElementById(`edit-${mid}-${field}`);
    if (viewEl && editEl) {
        viewEl.classList.add('hidden');
        editEl.classList.remove('hidden');
        editEl.focus();
    }
}

function disableMissionEdit(mid, field, value) {
    const viewEl = document.getElementById(`view-${mid}-${field}`);
    const editEl = document.getElementById(`edit-${mid}-${field}`);

    // Update data
    updateMissionField(mid, field, value);

    // Update view text (simple text update, formatting handles new lines)
    if (viewEl && editEl) {
        viewEl.innerText = value || '（クリックして編集）'; // innerText preserves newlines usually
        editEl.classList.add('hidden');
        viewEl.classList.remove('hidden');
    }
}

function renderMissionModalContent(mission) {
    const iceLevels = [
        { key: 'I', label: '基礎', fullLabel: '基礎・知識 (Ideas)', color: 'orange', icon: 'lightbulb', desc: '定義を教える' },
        { key: 'C', label: '関連', fullLabel: '関連・つながり (Connections)', color: 'cyan', icon: 'link', desc: '比較・区別させる' },
        { key: 'E', label: '応用', fullLabel: '応用・活用 (Extensions)', color: 'purple', icon: 'rocket', desc: '本質(Why)を理解させる' }
    ];

    const levelConfig = {
        'I': { color: 'orange', gradient: 'from-orange-500 to-amber-600' },
        'C': { color: 'cyan', gradient: 'from-cyan-500 to-blue-600' },
        'E': { color: 'purple', gradient: 'from-purple-500 to-pink-600' }
    };

    const currentLevel = levelConfig[mission.iceLevel] || levelConfig['I'];
    const color = currentLevel.color;

    // Unique ID for inputs to prevent conflicts
    const mid = mission.id;

    return `
        <!-- Modal Header -->
        <div class="bg-slate-900 border-b border-white/10 p-5 flex items-center justify-between shrink-0">
            <div class="flex items-center gap-4">
                <div class="w-12 h-12 rounded-xl bg-white/10 backdrop-blur flex items-center justify-center text-2xl font-bold text-white shadow-inner font-mono">
                    #${projectData.missions.findIndex(m => m.id === mid) + 1}
                </div>
                <div>
                     <input type="text" value="${mission.name || ''}" placeholder="エピソード名（例: 消えた時計）" 
                        oninput="updateMissionField('${mid}', 'name', this.value)" 
                        class="bg-transparent border-b border-white/30 text-white font-bold placeholder-white/50 focus:outline-none focus:border-white w-64 transition">
                    <div class="text-white/80 text-xs mt-1 font-mono tracking-wide">ID: ${mid.substring(0, 8)}...</div>
                </div>
            </div>
            
            <div class="flex items-center gap-3">
                <button onclick="if(confirm('削除しますか？')) { deleteMission('${mid}'); closeMissionModal(); }" 
                    class="w-9 h-9 flex items-center justify-center bg-red-500/20 hover:bg-red-500 text-white rounded-lg transition border border-red-500/30">
                    <i data-lucide="trash-2" class="w-5 h-5"></i>
                </button>
                
                <div class="w-px h-8 bg-white/20 mx-1"></div>
                
                <button onclick="closeMissionModal()" class="w-9 h-9 flex items-center justify-center bg-white/20 hover:bg-white text-slate-900 rounded-full transition shadow-lg">
                    <i data-lucide="x" class="w-5 h-5"></i>
                </button>
            </div>
        </div>
        
        <!-- Modal Body (Preview & Tweak Mode) -->
        <div class="flex-1 overflow-y-auto bg-slate-100 dark:bg-slate-950/50 p-6">
            <div class="max-w-4xl mx-auto space-y-8">
                
                <!-- 1. The Incident (Situation) -->
                <div class="grid grid-cols-1 gap-6">
                    <!-- Incident Card -->
                    <div class="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden group">
                        <div class="bg-slate-100 dark:bg-slate-800 px-4 py-2 flex items-center justify-between">
                            <span class="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-2">
                                <i data-lucide="alert-triangle" class="w-4 h-4 text-red-500"></i> 事件発生 (The Incident)
                            </span>
                            <span class="text-[10px] text-slate-400 bg-black/5 px-2 py-0.5 rounded">Click to Edit</span>
                        </div>
                        
                        <div class="p-0 relative min-h-[120px]">
                            <!-- View Mode -->
                            <div id="view-${mid}-situation" 
                                onclick="enableMissionEdit('${mid}', 'situation')"
                                class="p-6 w-full h-full cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition whitespace-pre-wrap text-md text-slate-700 dark:text-slate-300 leading-relaxed font-serif">
${mission.situation || '（どんな事件が起こった？... ここをクリックして入力）'}
                            </div>
                            <!-- Edit Mode -->
                            <textarea id="edit-${mid}-situation" 
                                onblur="disableMissionEdit('${mid}', 'situation', this.value)"
                                class="hidden absolute inset-0 w-full h-full p-6 bg-white dark:bg-slate-900 resize-none outline-none focus:ring-2 focus:ring-slate-500/50 font-serif text-md text-slate-700 dark:text-slate-300 leading-relaxed"
                                placeholder="例：教室の時計が全て12時で止まってしまった...">${mission.situation || ''}</textarea>
                        </div>
                    </div>
                </div>

                <!-- 2. The Chat Interface (Hook & Action) -->
                <div class="border-[16px] border-slate-800 rounded-[2.5rem] bg-slate-900 shadow-2xl overflow-hidden max-w-2xl mx-auto relative">
                    <!-- Phone Notch & Bar -->
                    <div class="absolute top-0 left-1/2 -translate-x-1/2 w-32 h-6 bg-slate-800 rounded-b-xl z-20"></div>
                    <div class="bg-slate-950 h-10 w-full border-b border-white/10 flex items-center justify-between px-6 pt-2">
                        <span class="text-xs text-white font-mono">12:30</span>
                        <div class="flex gap-1.5">
                            <div class="w-3 h-3 rounded-full bg-white/20"></div>
                            <div class="w-3 h-3 rounded-full bg-white/20"></div>
                        </div>
                    </div>

                    <!-- Chat Screen -->
                    <div class="bg-slate-50 dark:bg-slate-900 h-[400px] overflow-y-auto p-6 space-y-6 relative bg-grid-pattern">
                        
                        <!-- Consultation (SOS) -->
                        <div class="flex items-start gap-3 group">
                            <div class="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shrink-0 shadow-lg text-white font-bold">
                                ${projectData.character.name ? projectData.character.name[0] : 'C'}
                            </div>
                            <div class="flex flex-col items-start max-w-[80%]">
                                <span class="text-[10px] text-slate-400 ml-1 mb-1">${projectData.character.name || 'キャラクター'}から相談</span>
                                <div class="relative">
                                    <!-- View -->
                                    <div id="view-${mid}-characterSOS" 
                                        onclick="enableMissionEdit('${mid}', 'characterSOS')"
                                        class="px-5 py-3 rounded-2xl rounded-tl-sm bg-white dark:bg-slate-800 shadow-md text-slate-800 dark:text-slate-100 text-sm leading-relaxed cursor-pointer hover:ring-2 hover:ring-pink-400 transition relative">
                                        ${mission.characterSOS || '（キャー！大変、助けて！... ここをクリックして入力）'}
                                        
                                        <!-- Edit Hint -->
                                        <div class="absolute -right-2 -top-2 w-4 h-4 bg-pink-500 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition shadow">
                                            <i data-lucide="edit-2" class="w-2.5 h-2.5 text-white"></i>
                                        </div>
                                    </div>
                                    <!-- Edit -->
                                    <textarea id="edit-${mid}-characterSOS" 
                                        onblur="disableMissionEdit('${mid}', 'characterSOS', this.value)"
                                        class="hidden w-[280px] h-[100px] p-3 rounded-xl bg-white dark:bg-slate-800 border-2 border-pink-400 shadow-xl outline-none text-sm resize-none absolute top-0 left-0 z-10"
                                        placeholder="相談内容">${mission.characterSOS || ''}</textarea>
                                </div>
                            </div>
                        </div>

                        <!-- spacer for deleted action bubble -->
                        <div class="hidden"></div>

                    </div>
                    <!-- Home Indicator -->
                    <div class="bg-slate-950 h-8 w-full flex justify-center pt-2">
                        <div class="w-32 h-1 bg-white/20 rounded-full"></div>
                    </div>
                </div>
            </div>
        </div>
                        <!-- Success Response (Character Reply - Hidden until clicked or always visible as flow?) -> Let's show as flow -->
                        <div class="flex items-start gap-3 group mt-8">
                            <div class="w-10 h-10 rounded-full bg-green-500 flex items-center justify-center shrink-0 shadow-lg text-white font-bold">
                                <i data-lucide="smile" class="w-6 h-6 text-white"></i>
                            </div>
                            <div class="flex flex-col items-start max-w-[80%]">
                                <span class="text-[10px] text-green-600 dark:text-green-400 ml-1 mb-1">解決時の反応 (Happy)</span>
                                <div class="relative">
                                    <!-- View -->
                                    <div id="view-${mid}-successResponse" 
                                        onclick="enableMissionEdit('${mid}', 'successResponse')"
                                        class="px-5 py-3 rounded-2xl rounded-tl-sm bg-green-50 dark:bg-slate-800 border-2 border-green-200 dark:border-green-900 text-slate-800 dark:text-slate-100 text-sm leading-relaxed cursor-pointer hover:ring-2 hover:ring-green-400 transition relative">
                                        ${mission.successResponse || '（解決ありがとう！助かったよ！... ここをクリックして編集）'}
                                        
                                        <!-- Edit Hint -->
                                        <div class="absolute -right-2 -top-2 w-4 h-4 bg-green-500 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition shadow">
                                            <i data-lucide="edit-2" class="w-2.5 h-2.5 text-white"></i>
                                        </div>
                                    </div>
                                    <!-- Edit -->
                                    <textarea id="edit-${mid}-successResponse" 
                                        onblur="disableMissionEdit('${mid}', 'successResponse', this.value)"
                                        class="hidden w-[280px] h-[100px] p-3 rounded-xl bg-white dark:bg-slate-800 border-2 border-green-400 shadow-xl outline-none text-sm resize-none absolute top-0 left-0 z-10"
                                        placeholder="成功時のセリフ">${mission.successResponse || ''}</textarea>
                                </div>
                            </div>
                        </div>

                        <!-- Failure Response (Character Reply - Sad) -->
                        <div class="flex items-start gap-3 group">
                            <div class="w-10 h-10 rounded-full bg-orange-500 flex items-center justify-center shrink-0 shadow-lg text-white font-bold">
                                <i data-lucide="frown" class="w-6 h-6 text-white"></i>
                            </div>
                            <div class="flex flex-col items-start max-w-[80%]">
                                <span class="text-[10px] text-orange-600 dark:text-orange-400 ml-1 mb-1">失敗時の反応 (Retry)</span>
                                <div class="relative">
                                    <!-- View -->
                                    <div id="view-${mid}-failureResponse" 
                                        onclick="enableMissionEdit('${mid}', 'failureResponse')"
                                        class="px-5 py-3 rounded-2xl rounded-tl-sm bg-orange-50 dark:bg-slate-800 border-2 border-orange-200 dark:border-orange-900 text-slate-800 dark:text-slate-100 text-sm leading-relaxed cursor-pointer hover:ring-2 hover:ring-orange-400 transition relative">
                                        ${mission.failureResponse || '（うーん、ちょっと違うみたい... ここをクリックして編集）'}
                                        
                                        <!-- Edit Hint -->
                                        <div class="absolute -right-2 -top-2 w-4 h-4 bg-orange-500 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition shadow">
                                            <i data-lucide="edit-2" class="w-2.5 h-2.5 text-white"></i>
                                        </div>
                                    </div>
                                    <!-- Edit -->
                                    <textarea id="edit-${mid}-failureResponse" 
                                        onblur="disableMissionEdit('${mid}', 'failureResponse', this.value)"
                                        class="hidden w-[280px] h-[100px] p-3 rounded-xl bg-white dark:bg-slate-800 border-2 border-orange-400 shadow-xl outline-none text-sm resize-none absolute top-0 left-0 z-10"
                                        placeholder="失敗時のセリフ">${mission.failureResponse || ''}</textarea>
                                </div>
                            </div>
                        </div>
            </div>
            
            <div class="h-10"></div>
        </div>
        
        <!-- Modal Footer -->
        <div class="bg-white dark:bg-slate-900 p-4 border-t border-slate-200 dark:border-slate-700 flex justify-end shrink-0">
            <button onclick="closeMissionModal()" class="px-6 py-2 bg-slate-800 text-white font-bold rounded-lg hover:bg-slate-700 transition shadow-lg">
                閉じる (保存完了)
            </button>
        </div>
    `;
}

// --- Nodes Tab (Simplified Game Flow) ---
// ==========================================================================
// Node Editor Functions (ノード編集画面)
// ==========================================================================

// シーン（ノード）管理タブの描画
// ゲームのフローチャート表示と、各シーンの編集画面を提供します。
function renderNodesTab() {
    const apiKeyVal = globalApiKey || "";
    const char = projectData.character;
    const hasCharacter = char.name && char.name.length > 0;
    const hasMissions = projectData.missions.length > 0 && projectData.missions[0].name;
    const hasICE = projectData.ice.ideas.q || projectData.ice.connections.q || projectData.ice.extensions.q;

    // Check if game is ready to generate
    const isReady = hasCharacter && hasMissions && hasICE;

    // Find selected node
    const selectedNode = projectData.nodes.find(n => n.id === selectedNodeId) || projectData.nodes[0];

    return `
    <div class="space-y-6 pb-8">
            <!--Game Flow Overview-->
            <div class="cyber-card p-6 rounded-lg border-t-2 border-t-green-500 bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
                <div class="flex items-center gap-3 mb-4">
                    <i data-lucide="play-circle" class="text-green-500 dark:text-green-400 w-6 h-6"></i>
                    <div>
                        <h3 class="font-bold text-slate-800 dark:text-white font-mono tracking-wide">ゲームフロー</h3>
                        <p class="text-xs text-slate-500 font-mono">シンプルなチャット型ARG構造</p>
                    </div>
                </div>
                
                <!-- Flow Diagram -->
                <div class="flex items-center justify-between bg-slate-100 dark:bg-slate-800/50 rounded-xl p-6 mb-6 border border-slate-200 dark:border-slate-700">
                    <div class="flex flex-col items-center">
                        <div class="w-16 h-16 rounded-xl bg-blue-500/10 dark:bg-blue-500/20 border border-blue-500/30 dark:border-blue-500/50 flex items-center justify-center mb-2">
                            <i data-lucide="smartphone" class="w-8 h-8 text-blue-500 dark:text-blue-400"></i>
                        </div>
                        <span class="text-xs text-blue-500 dark:text-blue-400 font-bold">ホーム画面</span>
                        <span class="text-[10px] text-slate-500">開始</span>
                    </div>
                    <i data-lucide="chevron-right" class="w-6 h-6 text-slate-400 dark:text-slate-600"></i>
                    <div class="flex flex-col items-center">
                        <div class="w-16 h-16 rounded-xl bg-yellow-500/10 dark:bg-yellow-500/20 border border-yellow-500/30 dark:border-yellow-500/50 flex items-center justify-center mb-2">
                            <i data-lucide="bell" class="w-8 h-8 text-yellow-500 dark:text-yellow-400"></i>
                        </div>
                        <span class="text-xs text-yellow-500 dark:text-yellow-400 font-bold">通知</span>
                        <span class="text-[10px] text-slate-500">3秒後</span>
                    </div>
                    <i data-lucide="chevron-right" class="w-6 h-6 text-slate-400 dark:text-slate-600"></i>
                    <div class="flex flex-col items-center">
                        <div class="w-16 h-16 rounded-xl bg-purple-500/10 dark:bg-purple-500/20 border border-purple-500/30 dark:border-purple-500/50 flex items-center justify-center mb-2">
                            <i data-lucide="message-circle" class="w-8 h-8 text-purple-500 dark:text-purple-400"></i>
                        </div>
                        <span class="text-xs text-purple-500 dark:text-purple-400 font-bold">チャット</span>
                        <span class="text-[10px] text-slate-500">AI対話</span>
                    </div>
                    <i data-lucide="chevron-right" class="w-6 h-6 text-slate-400 dark:text-slate-600"></i>
                    <div class="flex flex-col items-center">
                        <div class="w-16 h-16 rounded-xl bg-green-500/10 dark:bg-green-500/20 border border-green-500/30 dark:border-green-500/50 flex items-center justify-center mb-2">
                            <i data-lucide="trophy" class="w-8 h-8 text-green-500 dark:text-green-400"></i>
                        </div>
                        <span class="text-xs text-green-500 dark:text-green-400 font-bold">評価結果</span>
                        <span class="text-[10px] text-slate-500">ICEスコア</span>
                    </div>
                </div>
                
                <!-- Status Checklist -->
                <div class="grid grid-cols-3 gap-4 mb-6">
                    <div class="p-3 rounded-lg ${hasCharacter ? 'bg-green-500/10 border border-green-500/30' : 'bg-red-500/10 border border-red-500/30'}">
                        <div class="flex items-center gap-2 mb-1">
                            <i data-lucide="${hasCharacter ? 'check-circle' : 'alert-circle'}" class="w-4 h-4 ${hasCharacter ? 'text-green-400' : 'text-red-400'}"></i>
                            <span class="text-xs font-bold ${hasCharacter ? 'text-green-400' : 'text-red-400'}">キャラクター</span>
                        </div>
                        <p class="text-[10px] text-slate-400">${hasCharacter ? char.name : '未設定'}</p>
                    </div>
                    <div class="p-3 rounded-lg ${hasMissions ? 'bg-green-500/10 border border-green-500/30' : 'bg-red-500/10 border border-red-500/30'}">
                        <div class="flex items-center gap-2 mb-1">
                            <i data-lucide="${hasMissions ? 'check-circle' : 'alert-circle'}" class="w-4 h-4 ${hasMissions ? 'text-green-400' : 'text-red-400'}"></i>
                            <span class="text-xs font-bold ${hasMissions ? 'text-green-400' : 'text-red-400'}">ミッション</span>
                        </div>
                        <p class="text-[10px] text-slate-400">${hasMissions ? projectData.missions.length + '個設定済み' : '未設定'}</p>
                    </div>
                    <div class="p-3 rounded-lg ${hasICE ? 'bg-green-500/10 border border-green-500/30' : 'bg-red-500/10 border border-red-500/30'}">
                        <div class="flex items-center gap-2 mb-1">
                            <i data-lucide="${hasICE ? 'check-circle' : 'alert-circle'}" class="w-4 h-4 ${hasICE ? 'text-green-400' : 'text-red-400'}"></i>
                            <span class="text-xs font-bold ${hasICE ? 'text-green-400' : 'text-red-400'}">学びの評価</span>
                        </div>
                        <p class="text-[10px] text-slate-400">${hasICE ? 'Step2で設定済み' : '未設定'}</p>
                    </div>
                </div>


                ${!isReady ? '<p class="text-xs text-red-400 mt-2">※ キャラクター設定、ミッション、学びの評価をすべて設定してください</p>' : ''}
            </div>

            <!--Game Settings-- >
            <div class="cyber-card p-6 rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
                <h4 class="font-bold text-slate-800 dark:text-white font-mono mb-4 flex items-center gap-2">
                    <i data-lucide="settings" class="w-4 h-4 text-cyber-cyan"></i> ゲーム設定
                </h4>
                <div class="grid grid-cols-2 gap-4">
                    <div>
                        <label class="cyber-label">通知までの待機時間 (秒)</label>
                        <input type="number" value="${projectData.gameSettings?.notificationDelay || 3}" oninput="if(!projectData.gameSettings) projectData.gameSettings = {}; projectData.gameSettings.notificationDelay = parseInt(this.value)" class="cyber-input w-full rounded px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white" min="1" max="10">
                    </div>
                    <div>
                        <label class="cyber-label">会話終了までのターン数目安</label>
                        <input type="number" value="${projectData.gameSettings?.maxTurns || 10}" oninput="if(!projectData.gameSettings) projectData.gameSettings = {}; projectData.gameSettings.maxTurns = parseInt(this.value)" class="cyber-input w-full rounded px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white" min="3" max="30">
                    </div>
                    <div class="col-span-2">
                        <label class="cyber-label">キャラクターの初期メッセージ</label>
                        <textarea oninput="if(!projectData.gameSettings) projectData.gameSettings = {}; projectData.gameSettings.initialMessage = this.value" class="cyber-input w-full rounded px-3 py-2 text-sm h-20 resize-none bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white" placeholder="例: こんにちは！助けてほしいことがあるの...">${projectData.gameSettings?.initialMessage || ''}</textarea>
                    </div>
                    <div class="col-span-2">
                        <label class="cyber-label">Geminiモデル名 (API Version)</label>
                        <input type="text" value="${projectData.gameSettings?.geminiModel || 'gemini-2.5-flash'}" oninput="if(!projectData.gameSettings) projectData.gameSettings = {}; projectData.gameSettings.geminiModel = this.value" class="cyber-input w-full rounded px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white" placeholder="例: gemini-2.5-flash">
                        <p class="text-[10px] text-slate-500 mt-1">※ AI生成機能やチャットノードのデフォルトモデルとして使用されます。</p>
                    </div>
                </div>
            </div>

            <!--Generated Nodes Editor-- >
    ${projectData.nodes.length > 0 ? `
            <div class="flex gap-4 h-[600px]">
                <!-- Node List -->
                <div class="w-1/3 cyber-card p-4 rounded-lg overflow-y-auto bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
                    <h4 class="font-bold text-slate-800 dark:text-white font-mono mb-4 flex items-center gap-2">
                        <i data-lucide="list" class="w-4 h-4 text-cyber-cyan"></i> シーン一覧
                    </h4>
                    <div class="space-y-2">
                        ${projectData.nodes.map((n, i) => `
                            <div onclick="selectedNodeId = '${n.id}'; renderStep();" class="cursor-pointer flex items-center gap-3 p-3 rounded border transition-all ${selectedNodeId === n.id ? 'bg-cyber-cyan/10 dark:bg-cyber-cyan/20 border-cyber-cyan' : 'bg-slate-50 dark:bg-slate-800/50 border-transparent hover:bg-slate-100 dark:hover:bg-slate-800'}">
                                <span class="w-6 h-6 rounded bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 font-mono">${i + 1}</span>
                                <div class="flex-1 min-w-0">
                                    <div class="text-xs font-bold ${selectedNodeId === n.id ? 'text-cyber-cyan' : 'text-slate-700 dark:text-slate-300'} truncate">${n.title}</div>
                                    <div class="text-[10px] text-slate-500 font-mono">${nodeTypes[n.type] || n.type}</div>
                                </div>
                                ${selectedNodeId === n.id ? '<i data-lucide="chevron-right" class="w-4 h-4 text-cyber-cyan"></i>' : ''}
                            </div>
                        `).join('')}
                    </div>
                </div>

                <!-- Node Editor -->
                <div class="flex-1 cyber-card p-6 rounded-lg overflow-y-auto bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
                    ${selectedNode ? `
                        <div class="flex items-center justify-between mb-6 pb-4 border-b border-slate-200 dark:border-slate-700">
                            <div class="flex items-center gap-3">
                                <div class="w-10 h-10 rounded bg-slate-200 dark:bg-slate-700 flex items-center justify-center">
                                    <i data-lucide="box" class="w-6 h-6 text-slate-500 dark:text-slate-400"></i>
                                </div>
                                <div>
                                    <h3 class="font-bold text-slate-800 dark:text-white text-lg">${selectedNode.title}</h3>
                                    <p class="text-xs text-slate-500 font-mono">ID: ${selectedNode.id} / TYPE: ${nodeTypes[selectedNode.type] || selectedNode.type}</p>
                                </div>
                            </div>
                        </div>

                        <div class="space-y-4">
                            ${renderNodeSpecificFields(selectedNode)}
                        </div>
                    ` : '<div class="h-full flex items-center justify-center text-slate-500">シーンを選択してください</div>'}
                </div>
            </div>
            ` : ''
        }
        </div >
    `;
}

// --- Mission Helper Functions ---
function selectMission(id) {
    selectedMissionId = id;
    renderStep();
}

function addMission() {
    const newId = 'mission_' + (projectData.missions.length + 1);
    projectData.missions.push({
        id: newId,
        name: "",
        iceLevel: "I",
        situation: "",
        characterSOS: "",
        advisorAction: "",
        successResponse: "",
        failureResponse: "",
        learningKeyword: ""
    });
    selectedMissionId = newId;
    renderStep();

    // Auto-open modal for the new mission
    setTimeout(() => {
        openMissionModal(newId);
    }, 100);
}

function deleteMission(id) {
    if (projectData.missions.length <= 1) {
        showToast('最低1つのミッションが必要です', 'warning');
        return;
    }
    if (confirm("このミッションを削除しますか？")) {
        projectData.missions = projectData.missions.filter(m => m.id !== id);
        selectedMissionId = projectData.missions[0].id;
        renderStep();
    }
}

function updateMissionField(id, field, value) {
    const mission = projectData.missions.find(m => m.id === id);
    if (mission) mission[field] = value;
}

// --- AIキャラクター生成 ---
// Gemini APIを使用して、設定に基づいたキャラクタープロフィールを生成する
async function generateCharacterWithAI() {
    const prompt = document.getElementById('ai-prompt-input').value;
    const apiKey = globalApiKey;

    if (!prompt || !apiKey) {
        showToast('キャラクター設定とAPIキー(サイドバー)を入力してください', 'warning');
        return;
    }
    const overlay = document.getElementById('ai-loading-overlay');
    document.getElementById('loading-text').textContent = "キャラクター生成中...";
    overlay.classList.remove('hidden');

    const aiPrompt = `
あなたは教育ゲームのキャラクターデザイナーです。以下の情報に基づいて、魅力的なヒロインキャラクターを作成してください。

[プロジェクト情報]
テーマ: ${projectData.meta.title || '教育ARG'}
学習目標: ${projectData.goals.after || '（未設定）'}

[キャラクター設定の希望]
        ${prompt}

以下のJSON形式のみを出力してください（マークダウン記法なし）:
{
    "name": "フルネーム（日本語）",
        "nameReading": "ふりがな",
            "age": "年齢・学年",
                "role": "物語での役割",
                    "location": "所在・舞台設定（詳細に）",
                        "appearance": "外見の詳細な描写",
                            "personality": "性格の特徴",
                                "specialTrait": "特殊な特徴や癖",
                                    "backstory": "バックストーリー"
}
`;

    try {
        const modelName = projectData.gameSettings?.geminiModel || 'gemini-2.5-flash';
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: aiPrompt }] }] })
        });

        const data = await response.json();
        if (data.error) throw new Error(data.error.message);

        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        const jsonStr = text.replace(/```json/g, '').replace(/```/g, '').trim();
        const result = JSON.parse(jsonStr);

        projectData.character = { ...projectData.character, ...result };
        renderStep();
        closeAIModal();
        showToast('キャラクター生成完了！', 'success');

    } catch (e) {
        showToast('生成エラー: ' + e.message, 'error');
    } finally {
        overlay.classList.add('hidden');
    }
}

// --- AI Mission Generator (ICE to Drama) ---
async function generateMissionsFromICE() {
    const setting = document.getElementById('ai-mission-setting')?.value || '';
    const apiKey = globalApiKey;

    if (!apiKey) {
        showToast('APIキー(サイドバー)を入力してください', 'warning');
        return;
    }

    const ice = projectData.ice;
    if (!ice.ideas.q && !ice.connections.q && !ice.extensions.q) {
        showToast('先にStep 2で学びの評価を設定してください', 'warning');
        return;
    }

    globalApiKey = apiKey;
    const overlay = document.getElementById('ai-loading-overlay');
    document.getElementById('loading-text').textContent = "ミッション変換中...";
    overlay.classList.remove('hidden');

    const char = projectData.character;
    const charInfo = char.name ? `
        キャラクター名: ${char.name}
        年齢: ${char.age}
        性格: ${char.personality}
        特徴: ${char.specialTrait}
        舞台: ${char.location}
        バックストーリー: ${char.backstory}
    ` : '（キャラクター未設定 - 適切なキャラクターを想定して作成してください）';

    const aiPrompt = `
あなたは教育ゲームデザイナーです。以下の情報をすべて活用して、ICE学習目標をドラマチックな「謎解きミッション」に変換してください。

[プロジェクト情報]
テーマ: ${projectData.meta.title || '教育ARG'}
学習目標 (Before): ${projectData.goals.before || '（未設定）'}
学習目標 (After): ${projectData.goals.after || '（未設定）'}

[キャラクター設定]
${charInfo}

[舞台設定のヒント]
${setting || char.location || '学校や日常的な場所'}

[ICE学習目標 - バックワードデザイン]
I (基礎・知識): ${ice.ideas.q || '（未設定）'}
  → 目標: ${ice.ideas.goal || '（未設定）'}
C (関連・つながり): ${ice.connections.q || '（未設定）'}
  → 目標: ${ice.connections.goal || '（未設定）'}
E (応用・活用): ${ice.extensions.q || '（未設定）'}
  → 目標: ${ice.extensions.goal || '（未設定）'}

[評価ルーブリック詳細]
${ice.rubricMatrix.map(r => `- ${r.category}: 
    I(${r.i_score}点)=${r.i_text}
    C(${r.c_score}点)=${r.c_text}
    E(${r.e_score}点)=${r.e_text}`).join('\n')}

[要件]
1. 各ICEレベル(I→C→E)を1つのミッションに変換し、3つの連続したミッションを作成
2. キャラクターの性格や口調を反映したセリフを作成
3. 各ミッションは前のミッションの続きとして物語が自然に繋がるようにする
4. SOSメッセージは学習者を自然に誘導する「困っている台詞」（50文字程度）
5. 成功時の反応は理解を示す感動的な台詞（50文字程度）
6. キャラクターの初期メッセージも生成する

以下のJSON形式のみを出力してください（マークダウン記法なし）:
{
    "initialMessage": "キャラクターがプレイヤーに最初に送るメッセージ（50文字程度、助けを求める内容）",
    "missions": [
        {
            "id": "mission_1",
            "name": "ミッション名（『〜』形式で魅力的に）",
            "iceLevel": "I",
            "situation": "状況設定（舞台と障害の描写、100文字程度）",
            "characterSOS": "キャラクターが助けを求める台詞（50文字程度）",
            "advisorAction": "プレイヤーに期待される行動",
            "successResponse": "理解した時のキャラクターの反応（50文字程度）",
            "failureResponse": "理解が不十分な時の反応（50文字程度）",
            "learningKeyword": "学習キーワード（カンマ区切り）"
        },
        {
            "id": "mission_2",
            "iceLevel": "C",
            ...同様の構造
        },
        {
            "id": "mission_3", 
            "iceLevel": "E",
            ...同様の構造
        }
    ]
}
    `;

    try {
        const modelName = projectData.gameSettings?.geminiModel || 'gemini-2.5-flash';
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: aiPrompt }] }] })
        });

        const data = await response.json();
        if (data.error) throw new Error(data.error.message);

        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        const jsonStr = text.replace(/```json/g, '').replace(/```/g, '').trim();
        const result = JSON.parse(jsonStr);

        if (result.missions && Array.isArray(result.missions) && result.missions.length > 0) {
            projectData.missions = result.missions;
            selectedMissionId = result.missions[0].id;

            // Set initial message in game settings
            if (result.initialMessage) {
                if (!projectData.gameSettings) projectData.gameSettings = {};
                projectData.gameSettings.initialMessage = result.initialMessage;
            }

            renderStep();
            showToast('ミッション変換完了！3つのドラマチックミッションと初期メッセージが生成されました。', 'success');
        } else {
            throw new Error("Invalid format");
        }

    } catch (e) {
        showToast('変換エラー: ' + e.message, 'error');
    } finally {
        overlay.classList.add('hidden');
    }
}

// --- Generate Simple Game Flow (Home → Notification → Chat → Result) ---
function generateSimpleGameFlow() {
    const apiKey = globalApiKey;
    if (!apiKey) {
        showToast('APIキー(サイドバー)を入力してください', 'warning');
        return;
    }

    const char = projectData.character;
    const settings = projectData.gameSettings || {};
    const notificationDelay = (settings.notificationDelay || 3) * 1000;
    const initialMessage = settings.initialMessage || `初めまして、${char.name || '？？'}です。相談員の\${playerName}さんですよね？ちょっと助けてほしいことがあって...。`;

    // Generate simplified node structure
    projectData.nodes = [
        {
            id: "n_opening",
            type: "opening",
            title: "オープニング",
            text: "ある日、あなたの元に届いた一枚のチラシ。\n\n『急募：お悩み相談室 カウンセラー』\n\n「誰にも言えない悩み、聞きます。」\n\n興味を持ったあなたは、スマホを取り出した...",
            buttonText: "検索を始める",
            next: "n1"
        },
        {
            id: "n1",
            type: "os_home",
            title: "ホーム画面",
            content: "ゲーム開始",
            next: "n_search",
            apps: ["search", "mail", "phone", "browser", "message-circle"]
        },
        {
            id: "n_search",
            type: "search",
            title: "検索アプリ",
            query: "お悩み相談室 バイト",
            hint: "チラシに書いてあった「お悩み相談室 バイト」で検索してみよう",
            next: "n_web"
        },
        {
            id: "n_web",
            type: "web",
            title: "Webサイト",
            url: "recruit.onayami-soudan.net",
            html: `<div class="p-6 bg-white text-slate-800 min-h-full">
                <header class="border-b pb-4 mb-4 flex justify-between items-center">
                    <h1 class="text-xl font-bold text-green-600">お悩み相談室</h1>
                    <span class="text-xs bg-green-100 text-green-600 px-2 py-1 rounded">採用情報</span>
                </header>
                
                <div class="mb-6">
                    <img src="https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?w=500&q=80" class="w-full h-40 object-cover rounded-lg mb-4 shadow-md">
                    <h2 class="text-lg font-bold mb-2">あなたの優しさが、誰かの救いになる。</h2>
                    <p class="text-sm leading-relaxed text-slate-600 mb-4">
                        お悩み相談室では、人々の抱える不安や悩みに耳を傾ける「カウンセラー」を募集しています。
                        専門的な知識は問いません。大切なのは、相手の心に寄り添うことです。
                    </p>
                </div>

                <div class="bg-green-50 p-4 rounded-lg mb-6 border border-green-100">
                    <h3 class="font-bold text-green-800 text-sm mb-2">募集要項</h3>
                    <ul class="text-xs space-y-2 text-green-900">
                        <li class="flex gap-2"><span class="font-bold">職種:</span> オンラインカウンセラー</li>
                        <li class="flex gap-2"><span class="font-bold">報酬:</span> 完全出来高制（相談者の満足度による）</li>
                        <li class="flex gap-2"><span class="font-bold">勤務:</span> 24時間いつでも対応可能</li>
                    </ul>
                </div>

                <button onclick="triggerNext('n_form')" class="w-full bg-gradient-to-r from-green-600 to-teal-600 text-white font-bold py-4 rounded-lg shadow-lg hover:from-green-500 hover:to-teal-500 transition transform hover:scale-[1.02]">
                    今すぐ応募する
                </button>
                <p class="text-[10px] text-center text-slate-400 mt-4">© Onayami Soudan Inc.</p>
            </div>`,
            next: "n_form"
        },
        {
            id: "n_form",
            type: "form",
            title: "応募フォーム",
            description: "以下のフォームに必要事項を入力し、応募してください。",
            submitText: "上記の内容で応募する",
            successMessage: "ご応募ありがとうございます。\n\n書類選考の結果は、追ってメールにてご連絡いたします。\n(※通常、数秒以内に自動返信メールが届きます)",
            next: "n_email"
        },
        {
            id: "n_email",
            type: "email",
            title: "採用通知メール",
            sender: "hr@onayami-soudan.net",
            subject: "【採用通知】お悩み相談室 採用担当",
            body: "この度はお悩み相談室へご応募いただき、誠にありがとうございます。\n\n厳正なる審査の結果、あなたを「カウンセラー」として採用することとなりました。\n\nつきましては、早速ですが担当していただく相談者「" + (char.name || "相談者") + "」をご紹介いたします。\n\n以下のURLから専用チャットルームへアクセスし、相談を開始してください。\n相談者は現在、深い悩みを抱えており、あなたの言葉を待っています。\n\n▼ 相談者とのチャットルーム\nhttps://chat.onayami-soudan.net/room/" + Math.floor(Math.random() * 10000),
            linkText: "チャットルームへ移動 (相談開始)",
            next: "n3"
        },
        {
            id: "n3",
            type: "chat",
            title: `${char.name || 'キャラクター'}との会話`,
            partner: char.name || "???",
            icon: char.icon || "",
            chatMode: "ai",
            modelName: "gemini-2.5-flash",
            apiKey: apiKey,
            useIcePrompt: true,
            useFullContext: true,
            initialMsg: initialMessage,
            messages: [{ text: initialMessage, sender: 'them' }],
            systemPrompt: buildComprehensiveSystemPrompt(),
            exitCondition: "ai_decision",
            passNext: "n_phone_ending",
            failNext: "n_phone_ending",
            scoreThreshold: 60
        },
        {
            id: "n_phone_ending",
            type: "phone",
            title: "社長からの電話",
            caller: "社長",
            duration: 8000,
            script: "もしもし、お疲れ様。君の指導の様子、見させてもらったよ...。",
            next: "n_ending"
        },
        {
            id: "n_ending",
            type: "ending",
            title: "エンディング",
            credits: `
                        [CAST]
                        ${char.name || 'Character'}
                        
                        [SCENARIO]
                        ${projectData.meta.author || 'You'}
                        
                        [SPECIAL THANKS]
                        Future Education
                    `,
            next: "result_good"
        },
        {
            id: "result_good",
            type: "result",
            title: "評価結果",
            isGood: true,
            message: "お疲れ様でした！あなたの助言が評価されます。",
            showEvaluation: true,
            certificateGood: "あなたは、本プロジェクトにおいて\\n優れた洞察力と行動力を発揮し\\n問題解決に多大なる貢献をされました。\\nその功績を称え、ここに感謝の意を表します。",
            certificateBad: "あなたは、本プロジェクトに参加しましたが\\n残念ながら期待される成果には\\n到達しませんでした。\\n今後の更なる成長と活躍を期待します。"
        }
    ];

    selectedNodeId = "n_opening";
    renderStep();
    showToast('ARGゲームフローを生成しました！Step 5でビルドして確認してください。', 'success', 5000);
}

// --- Build Comprehensive System Prompt for AI Chat ---
function buildComprehensiveSystemPrompt() {
    const char = projectData.character;
    const ice = projectData.ice;
    const missions = projectData.missions;

    // Build mission details
    const missionDetails = missions.map((m, i) => `
フェーズ${i + 1} [${m.iceLevel}レベル]: ${m.name}
- 状況: ${m.situation}
- あなたのSOS: ${m.characterSOS}
- 期待される助言: ${m.advisorAction}
- 理解したら: ${m.successResponse}
- 不十分なら: ${m.failureResponse}
- キーワード: ${m.learningKeyword}
    `).join('\n');

    // Build rubric details
    const rubricDetails = ice.rubricMatrix.map(r =>
        `${r.category}: I(${r.i_score}点)=${r.i_text}, C(${r.c_score}点)=${r.c_text}, E(${r.e_score}点)=${r.e_text}`
    ).join('\n');

    return `あなたは「${char.name || 'キャラクター'}」として振る舞ってください。

【キャラクター設定】
名前: ${char.name || '（名前未設定）'}
年齢: ${char.age || '（年齢未設定）'}
性格: ${char.personality || '好奇心旺盛だが少し臆病'}
特徴: ${char.specialTrait || '（特徴未設定）'}
場所: ${char.location || '（場所未設定）'}
背景: ${char.backstory || '（背景未設定）'}

【あなたの役割】
プレイヤーに助けを求め、対話を通じて学習内容を引き出してください。
プレイヤーの回答の質に応じて、フェーズI→C→Eと段階的に進めてください。

【学習目標】
Before: ${projectData.goals.before || ''}
After: ${projectData.goals.after || ''}

【ミッション構成】
${missionDetails}

【評価基準（学びの評価）】
${rubricDetails}

【学習ナレッジ（参照資料）】
${ice.knowledge ? ice.knowledge : '（特になし）'}

【重要な指示】
1. プレイヤーの発言が、上記の「学習ナレッジ」の内容に基づいているか、あるいは矛盾していないかを確認してください。
2. プレイヤーが知識不足の場合は、ナレッジの内容をヒントとして少しずつ提供してください。
3. 常にキャラクター「${char.name}」として振る舞ってください。
4. プレイヤーの回答が短い場合や曖昧な場合は、具体例を挙げるよう促してください。
5. プレイヤーの回答が正確なら次のフェーズに進み、不十分なら追加のヒントを求めてください
6. フェーズI(基礎)→C(関連)→E(応用)の順で進めてください
7. Eレベルまで到達したら、感謝を伝えて [[END]] を返答の最後に付けてください
8. プレイヤーが何度も間違えたり、会話が10往復を超えたら [[END]] を付けてください

【返答例】
- I段階で助けを求める: 「ねえ、○○って何なの？検索してみてくれない？」
- 理解したとき: 「なるほど！○○ってそういう意味だったんだ！」
- もっと知りたい時: 「じゃあ、△△との違いは何かな？」
- E段階クリア: 「すごい！私、わかったよ。ありがとう！ [[END]]」`;
}

// --- Story Template Helper ---
function applyStoryTemplate() {
    const templateText = "これは、プレイヤーが塾のアルバイトに応募し、3秒後に採用のメールが届き、そのメールに塾長に連絡をする旨が書いてあって、電話をするとデザイナーになりたい生徒を任されたいと一方的に話される。その後、メールが届き、その生徒とのチャットルームへと案内される。プレイヤーは生徒とのチャットを通して生徒の夢を応援する。もし生徒の夢を叶えられたらゲームクリア。生徒に納得されず夢を叶えられなかったらゲームオーバー。学長からお叱りの電話がくる。";

    const textarea = document.getElementById('story-outline-area');
    if (textarea) {
        textarea.value = templateText;
        projectData.storyOutline = templateText;
        // Flash effect
        textarea.classList.add('border-cyber-cyan', 'shadow-[0_0_15px_rgba(6,182,212,0.3)]');
        setTimeout(() => textarea.classList.remove('border-cyber-cyan', 'shadow-[0_0_15px_rgba(6,182,212,0.3)]'), 500);
    }
}

// --- AIシナリオ生成 ---
// Gemini APIを使用して、ゲームのシーン遷移（ノードリスト）を生成する
async function generateScenarioWithAI() {
    const apiKey = globalApiKey;
    const modelName = document.getElementById('gen-model-name')?.value || 'gemini-2.5-flash';
    if (!apiKey) {
        showToast('APIキー(サイドバー)を入力してください', 'warning');
        return;
    }

    const overlay = document.getElementById('ai-loading-overlay');
    document.getElementById('loading-text').textContent = "AIアーキテクト: シナリオ構造を生成中...";
    overlay.classList.remove('hidden');

    const prompt = `
        あなたは教育ゲームデザイナーです。以下の情報に基づいて、ARG（代替現実ゲーム）のシナリオノードリストをJSON形式で生成してください。

        [プロジェクト情報]
        タイトル: ${projectData.meta.title}
        学習目標: ${projectData.goals.after}
        ストーリー概要: ${projectData.storyOutline}
        
        [ICEモデル(学習到達目標)]
        I(基礎): ${projectData.ice.ideas.q}
        C(関連): ${projectData.ice.connections.q}
        E(応用): ${projectData.ice.extensions.q}
        
        [要件]
        1. プレイヤーがスマホ画面上のアプリ(検索, Web, 電話, メール, チャット)を操作して進む形式です。
        2. ノードタイプは以下から適切なものを選んでください:
            - 'os_home': ホーム画面 (必須: 最初はこれ)
            - 'search': 検索アプリ (queryで正解ワードを指定)
            - 'web': Webサイト表示
            - 'form': 応募フォームなど
            - 'phone': 架空の着信
            - 'email': メールの受信
            - 'chat': メッセージアプリ
            - 'delay': 待機時間演出
            - 'result': エンディング (Good/Bad)
        3. チャットノード('chat')では、生徒役がICEモデルに基づいた質問をするように 'systemPrompt' を設定してください。
        4. 最初のノードIDは必ず 'n1' とし、遷移先('next')でノードを繋げてください。
        5. 出力は純粋なJSON配列のみにしてください（マークダウン記法なし）。
        
        [出力JSON構造の例]
        [
            { "id": "n1", "type": "os_home", "title": "ホーム", "content": "...", "next": "n2", "apps": ["search", "mail", "phone", "browser"] },
            { "id": "n2", "type": "search", "title": "検索", "query": "...", "hint": "...", "next": "n3" },
            ...
            { "id": "end_good", "type": "result", "title": "Good End", "isGood": true, "message": "..." }
        ]
    `;

    try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ role: "user", parts: [{ text: prompt }] }]
            })
        });

        const data = await response.json();
        if (data.error) throw new Error(data.error.message);

        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        const jsonStr = text.replace(/```json/g, '').replace(/```/g, '').trim();
        const newNodes = JSON.parse(jsonStr);

        // Validate basic structure
        if (Array.isArray(newNodes) && newNodes.length > 0) {
            projectData.nodes = newNodes;
            selectedNodeId = newNodes[0].id;
            renderStep(); // Refresh
            showToast('シナリオ生成が完了しました！', 'success');
        } else {
            throw new Error("Invalid JSON format");
        }

    } catch (e) {
        showToast('システムエラー: ' + e.message, 'error');
    } finally {
        overlay.classList.add('hidden');
    }
}

function handleImageUpload(event, nodeId, field = 'initialImage') {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (e) {
        updateNodeField(nodeId, field, e.target.result);
    };
    reader.readAsDataURL(file);
}

function handleCharacterImageUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (e) {
        // Ensure character object exists
        if (!projectData.character) projectData.character = {};
        projectData.character.icon = e.target.result;
        renderStep();
    };
    reader.readAsDataURL(file);
}

function handleAudioUpload(event, nodeId, field) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (e) {
        updateNodeField(nodeId, field, e.target.result);
    };
    reader.readAsDataURL(file);
}

// ノードの種類に応じた固有の入力フィールドを描画する関数
// チャット、メール、電話など、選択されたノードタイプに合わせてフォームを切り替えます。
function renderNodeSpecificFields(node) {
    let html = '';
    const mkInput = (lbl, key, val, type = 'text', placeholder = '') => `
        <div class="mb-4">
            <label class="cyber-label">${lbl}</label>
            <input type="${type}" value="${val || ''}" placeholder="${placeholder}" oninput="updateNodeField('${node.id}', '${key}', this.value)" class="cyber-input w-full rounded px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white">
        </div>`;

    const mkTextarea = (lbl, key, val, placeholder = '') => `
        <div class="mb-4">
            <label class="cyber-label">${lbl}</label>
            <textarea oninput="updateNodeField('${node.id}', '${key}', this.value)" placeholder="${placeholder}" class="cyber-input w-full rounded px-3 py-2 text-sm h-24 bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white">${val || ''}</textarea>
        </div>`;

    if (node.type === 'search') {
        html += mkInput('正解検索ワード (Correct Query)', 'query', node.query, 'text', '例: 未来進学塾 バイト');
        html += mkInput('ヒント文 (Hint)', 'hint', node.hint, 'text', '例: 「未来進学塾」で検索してみよう');
    } else if (node.type === 'web') {
        html += mkInput('URLバー表示', 'url', node.url, 'text', '例: recruit.mirai-juku.edu');
        html += mkTextarea('ページ内HTML (Tailwind可)', 'html', node.html, '例: <div class="p-4">...</div>');
    } else if (node.type === 'opening') {
        html += mkTextarea('ストーリー概要 (Type Effect)', 'text', node.text, '例: これは、とある少女の物語...');
        html += mkInput('開始ボタンテキスト', 'buttonText', node.buttonText, 'text', '例: 物語の扉を開く');
        html += `
        <div class="mb-4 flex items-center">
            <input type="checkbox" id="requirePlayerName-${node.id}" ${node.requirePlayerName ? 'checked' : ''} onchange="updateNodeField('${node.id}', 'requirePlayerName', this.checked)" class="mr-2">
            <label for="requirePlayerName-${node.id}" class="cyber-label mb-0 cursor-pointer">プレイヤー名の入力を求める</label>
        </div>`;
    } else if (node.type === 'form') {
        html += mkInput('フォームタイトル', 'title', node.title, 'text', '例: 未来進学塾 講師応募フォーム');
        html += mkTextarea('説明文', 'description', node.description, '例: 以下のフォームに必要事項を入力してください。');
        html += mkInput('送信ボタンテキスト', 'submitText', node.submitText, 'text', '例: 送信する');
        html += mkTextarea('送信完了メッセージ', 'successMessage', node.successMessage, '例: 応募を受け付けました。');
    } else if (node.type === 'phone') {
        html += mkInput('発信者名', 'caller', node.caller, 'text', '例: 塾長');
        html += `
        <div class="mb-4">
            <label class="cyber-label">発信者アイコン (Caller Icon)</label>
            <div class="flex gap-2">
                <input type="text" value="${node.callerIcon || ''}" placeholder="Base64 / URL..." oninput="updateNodeField('${node.id}', 'callerIcon', this.value)" class="cyber-input flex-1 rounded px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white">
                <label class="cursor-pointer bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 px-3 py-2 rounded text-sm flex items-center justify-center transition">
                    <i data-lucide="image" class="w-4 h-4"></i>
                    <input type="file" accept="image/*" class="hidden" onchange="handleImageUpload(event, '${node.id}', 'callerIcon')">
                </label>
            </div>
        </div>`;
        html += mkInput('通話時間 (ms)', 'duration', node.duration, 'number', '例: 6000');

        html += `
        <div class="mb-4 space-y-4">
            <div class="p-3 bg-green-500/10 rounded border border-green-500/20">
                <label class="cyber-label text-green-500">合格時音声 (Pass Audio)</label>
                <div class="flex gap-2 items-center">
                    <audio controls src="${node.audioGood || ''}" class="h-8 w-full max-w-[200px] ${node.audioGood ? '' : 'hidden'}"></audio>
                    <label class="cursor-pointer bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 px-3 py-2 rounded text-sm flex items-center justify-center transition">
                        <i data-lucide="music" class="w-4 h-4 mr-2"></i> Upload
                        <input type="file" accept="audio/*" class="hidden" onchange="handleAudioUpload(event, '${node.id}', 'audioGood')">
                    </label>
                    ${node.audioGood ? `<button onclick="updateNodeField('${node.id}', 'audioGood', ''); renderStep();" class="text-red-400 hover:text-red-300"><i data-lucide="trash-2" class="w-4 h-4"></i></button>` : ''}
                </div>
            </div>

            <div class="p-3 bg-red-500/10 rounded border border-red-500/20">
                <label class="cyber-label text-red-500">不合格時音声 (Fail Audio)</label>
                <div class="flex gap-2 items-center">
                    <audio controls src="${node.audioBad || ''}" class="h-8 w-full max-w-[200px] ${node.audioBad ? '' : 'hidden'}"></audio>
                    <label class="cursor-pointer bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 px-3 py-2 rounded text-sm flex items-center justify-center transition">
                        <i data-lucide="music" class="w-4 h-4 mr-2"></i> Upload
                        <input type="file" accept="audio/*" class="hidden" onchange="handleAudioUpload(event, '${node.id}', 'audioBad')">
                    </label>
                    ${node.audioBad ? `<button onclick="updateNodeField('${node.id}', 'audioBad', ''); renderStep();" class="text-red-400 hover:text-red-300"><i data-lucide="trash-2" class="w-4 h-4"></i></button>` : ''}
                </div>
            </div>
        </div>`;

        html += mkTextarea('通話スクリプト (プレビュー用)', 'script', node.script, '例: 電話ありがとう...');
    } else if (node.type === 'email') {
        html += mkInput('差出人 (Sender)', 'sender', node.sender, 'text', '例: hr@mirai-juku.edu');
        html += mkInput('件名 (Subject)', 'subject', node.subject, 'text', '例: 採用通知');
        html += mkTextarea('本文 (Body)', 'body', node.body, 'メールの本文...');
        html += mkInput('アクションボタン名', 'linkText', node.linkText, 'text', '例: 塾長に電話する');
    } else if (node.type === 'delay') {
        html += mkInput('待機時間 (ms)', 'duration', node.duration, 'number', '例: 3000');
    } else if (node.type === 'chat') {
        html += mkInput('チャット相手の名前', 'partner', node.partner, 'text', '例: ケンタ');

        html += `
        <div class="mb-4">
            <label class="cyber-label">相手のアイコン (Partner Icon)</label>
            <div class="flex gap-2">
                <input type="text" value="${node.icon || ''}" placeholder="Base64 / URL..." oninput="updateNodeField('${node.id}', 'icon', this.value)" class="cyber-input flex-1 rounded px-3 py-2 text-sm text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white">
                <label class="cursor-pointer bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 px-3 py-2 rounded text-sm flex items-center justify-center transition">
                    <i data-lucide="image" class="w-4 h-4"></i>
                    <input type="file" accept="image/*" class="hidden" onchange="handleImageUpload(event, '${node.id}', 'icon')">
                </label>
            </div>
        </div>`;

        html += mkInput('初期メッセージ', 'initialMsg', node.messages && node.messages[0] ? node.messages[0].text : '', 'text', '例: こんにちは！');

        html += `
        <div class="mb-4">
            <label class="cyber-label">初期画像 (Initial Image)</label>
            <div class="flex gap-2">
                <input type="text" value="${node.initialImage || ''}" placeholder="https://..." oninput="updateNodeField('${node.id}', 'initialImage', this.value)" class="cyber-input flex-1 rounded px-3 py-2 text-sm text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white">
                <label class="cursor-pointer bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 px-3 py-2 rounded text-sm flex items-center justify-center transition">
                    <i data-lucide="image" class="w-4 h-4"></i>
                    <input type="file" accept="image/*" class="hidden" onchange="handleImageUpload(event, '${node.id}')">
                </label>
            </div>
        </div>`;

        // Chat Mode Selection
        const mode = node.chatMode || 'simple';
        html += `
            <div class="mb-4">
                <label class="cyber-label">チャット動作モード</label>
                <select onchange="updateNodeField('${node.id}', 'chatMode', this.value); renderStep();" class="cyber-input w-full rounded px-3 py-2 text-sm font-bold text-cyber-cyan bg-slate-50 dark:bg-slate-900 border-cyber-cyan/50 focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white">
                    <option value="simple" ${mode === 'simple' ? 'selected' : ''}>シナリオ進行 (一方通行)</option>
                    <option value="rule" ${mode === 'rule' ? 'selected' : ''}>ルールベース応答 (キーワード一致)</option>
                    <option value="ai" ${mode === 'ai' ? 'selected' : ''}>AI対話 (Gemini API)</option>
                </select>
            </div>
        `;

        if (mode === 'simple') {
            html += `<div class="p-3 bg-slate-100 dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400 rounded mb-2 border border-slate-200 dark:border-slate-700">ユーザーが何か送信すると、即座に「次のシーン」へ遷移します。</div>`;
        } else if (mode === 'rule') {
            html += `<div class="p-3 bg-blue-50 dark:bg-blue-900/20 text-xs text-blue-600 dark:text-blue-300 rounded mb-2 border border-blue-200 dark:border-blue-800">設定したキーワードが含まれると、指定の返答をします。</div>`;
            html += mkTextarea('ルール設定 JSON [{"key":"hi","res":"hello"}]', 'rules', typeof node.rules === 'string' ? node.rules : JSON.stringify(node.rules || [], null, 2), '[{"key":"はい","res":"了解"}]');
        } else if (mode === 'ai') {
            html += `<div class="p-3 bg-purple-50 dark:bg-purple-900/20 text-xs text-purple-600 dark:text-purple-300 rounded mb-2 border border-purple-200 dark:border-purple-800">Gemini APIを使用して、文脈に応じた返答を生成します。</div>`;
            html += mkInput('使用モデル名', 'modelName', node.modelName || projectData.gameSettings?.geminiModel || 'gemini-2.5-flash', 'text', '例: gemini-2.5-flash');

            html += mkTextarea('システムプロンプト (AIの人格・役割)', 'systemPrompt', node.systemPrompt, '例: あなたは高校生のケンタです...');
            html += mkInput('Gemini APIキー (個別設定 - 空欄なら共通キー)', 'apiKey', node.apiKey, 'password', '空欄の場合は共通キーを使用');

            html += `
                <div class="grid grid-cols-2 gap-2 mb-2 p-3 bg-slate-100 dark:bg-slate-800/30 rounded border border-slate-200 dark:border-slate-700">
                        <div>
                        <label class="cyber-label text-[10px]">終了条件タイプ</label>
                        <select onchange="updateNodeField('${node.id}', 'exitCondition', this.value)" class="cyber-input w-full rounded px-2 py-1 text-xs bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white">
                            <option value="count" ${node.exitCondition === 'count' ? 'selected' : ''}>会話回数 (Turn Count)</option>
                            <option value="keyword" ${node.exitCondition === 'keyword' ? 'selected' : ''}>特定ワード (Keyword)</option>
                        </select>
                        </div>
                        <div>
                        <label class="cyber-label text-[10px]">条件値</label>
                        <input type="text" value="${node.exitValue || ''}" oninput="updateNodeField('${node.id}', 'exitValue', this.value)" class="cyber-input w-full rounded px-2 py-1 text-xs bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white" placeholder="例: 5 または 'なるほど'">
                        </div>
                </div>
                `;
        }

    } else if (node.type === 'ending') {
        html += mkInput('タイトル', 'title', node.title, 'text', '例: エンディング');
        html += mkTextarea('スタッフロール / クレジット', 'credits', node.credits, '例: [CAST]\nPlayer\n\n[SCENARIO]\nYou');

    } else if (node.type === 'result') {
        html += mkInput('タイトル', 'title', node.title, 'text', '例: 評価結果');
        html += mkTextarea('メッセージ', 'message', node.message, '例: ミッションコンプリート！');

        html += `
            <div class="mb-4 p-3 bg-slate-100 dark:bg-slate-800/50 rounded border border-slate-200 dark:border-slate-700">
                <label class="cyber-label mb-2">合格判定基準 (ICEスコア)</label>
                <div class="flex items-center gap-2">
                    <span class="text-xs text-slate-500 dark:text-slate-400">合計</span>
                    <input type="number" value="${node.scoreThreshold || 60}" oninput="updateNodeField('${node.id}', 'scoreThreshold', this.value)" class="cyber-input w-20 rounded px-2 py-1 text-sm text-center font-bold text-cyber-cyan bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-cyber-cyan focus:bg-white dark:focus:bg-slate-800 focus:text-slate-900 dark:focus:text-white">
                    <span class="text-xs text-slate-500 dark:text-slate-400">点以上で合格</span>
                </div>
            </div>
        `;

        html += mkTextarea('認定証 本文（合格時）', 'certificateGood', node.certificateGood || "本プロジェクトにおいて、所定の要件を満たし優れた成果を上げたことを、ここに証します。", '合格時の認定証本文');
        html += mkTextarea('退職辞令 本文（不合格時）', 'certificateBad', node.certificateBad || "貴殿は本プロジェクトにおいて期待される成果を上げることができませんでした。\\nよって、本日付でプロジェクトからの退任を命じます。", '不合格時の辞令本文');

        html += `<div class="mb-4 flex items-center gap-2 p-3 bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700"><input type="checkbox" id="isGoodCheck" ${node.isGood ? 'checked' : ''} onchange="updateNodeField('${node.id}', 'isGood', this.checked)" class="w-4 h-4 accent-cyber-cyan"><label for="isGoodCheck" class="text-sm font-bold text-slate-800 dark:text-white">強制Good End扱いにする</label></div>`;
    }
    return html;
}

// Step 1-3の内容から配布資料を自動生成
function autoGenerateMaterials() {
    console.log("autoGenerateMaterials called"); // Debug log
    const p = projectData;
    const o = p.onboarding;

    // 1. 学習ガイダンス (Paper 1)
    o.paper1.title = "まず初めにこの紙を読んでください";
    o.paper1.contents = "学習ガイダンス（本紙）、ゲームスタートガイド、チラシ";

    let guidanceText = "この学習では、以下の目標達成を目指します。\n\n";
    if (p.goals.before) guidanceText += `【現状】\n${p.goals.before}\n\n`;
    if (p.goals.after) guidanceText += `【目標】\n${p.goals.after}\n\n`;
    guidanceText += "楽しみながら、最後まで取り組んでください。";
    o.paper1.howToPlay = guidanceText;


    // 2. 導入ストーリー (Paper 2)
    o.paper2.title = "プロローグ";
    let prologueText = "";
    if (p.storyOutline) {
        prologueText += `${p.storyOutline}\n\n`;
    }
    if (p.character.name) {
        prologueText += `登場人物: ${p.character.name}\n`;
    }
    if (p.character.personality) {
        prologueText += `性格: ${p.character.personality}\n`;
    }
    o.paper2.story = prologueText;

    o.paper2.role = "相談員";
    o.paper2.action = "QRコードを読み取って、物語を始めよう。";

    // 3. チラシ (Paper 3)
    // Search Nodeから検索ワードを取得
    const searchNode = p.nodes.find(n => n.type === 'search');
    if (searchNode && searchNode.query) {
        o.paper3.searchKeyword = searchNode.query;
    }

    if (p.goals.after) {
        o.paper3.catchphrase = `「${p.goals.after}」\nそんなあなたを待っています。`;
    }

    // Web Nodeからタイトルを取得
    const webNode = p.nodes.find(n => n.type === 'web');
    if (webNode && webNode.title) {
        o.paper3.jobTitle = webNode.title;
        o.paper3.title = "スタッフ募集";
    } else {
        o.paper3.jobTitle = "スタッフ募集";
        o.paper3.title = "求人情報";
    }

    o.paper3.description = "未経験者歓迎。あなたの経験を活かしてみませんか？";

    // 更新を反映
    const container = document.getElementById('step-content');
    if (container) {
        renderPaperMaterials(container);
    }
    showToast('ステップ1-3の内容から資料を自動生成しました', 'success');
}
// Expose to window for onclick access
window.autoGenerateMaterials = autoGenerateMaterials;

// --- STEP 4: 導入資料作成 (旧Step 6) ---
// プレイヤーに配布するPDF資料のプレビューと編集
// グローバル変数としてタブ状態とズームレベルを管理
window.activePaperTab = window.activePaperTab || 'paper1';
window.paperPreviewScale = window.paperPreviewScale || 0.75;

function renderPaperMaterials(container) {
    const p = projectData;
    const o = p.onboarding;
    const activeTab = window.activePaperTab;
    const scale = window.paperPreviewScale;

    // Generate Rubric Table HTML for preview
    const rubricRows = p.ice.rubricMatrix.map(r => `
        <tr>
            <td>${r.category || '（未入力）'}</td>
            <td>${r.i_text || '...'} (${r.i_score}点)</td>
            <td>${r.c_text || '...'} (${r.c_score}点)</td>
            <td>${r.e_text || '...'} (${r.e_score}点)</td>
        </tr>
    `).join('');

    // Tabs configuration
    const tabs = [
        { id: 'paper1', label: '学習ガイダンス', icon: 'file-text', color: 'cyber-cyan' },
        { id: 'paper2', label: '導入ストーリー', icon: 'film', color: 'cyber-purple' },
        { id: 'paper3', label: '求人チラシ', icon: 'megaphone', color: 'yellow-500' }
    ];

    container.innerHTML = `
        <div class="flex gap-6 h-full">
            <!-- Left: Editor Side -->
            <div class="w-[400px] flex flex-col gap-4">
                <!-- Navigation Tabs -->
                <div class="flex p-1 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
                    ${tabs.map(tab => {
        const isActive = activeTab === tab.id;
        return `
                        <button onclick="window.activePaperTab = '${tab.id}'; renderStep();" 
                            class="flex-1 py-2 px-2 rounded-lg text-xs font-bold transition-all flex flex-col items-center gap-1 ${isActive
                ? `bg-${tab.color}/10 text-${tab.color} shadow-sm border border-${tab.color}/20`
                : 'text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
            }">
                            <i data-lucide="${tab.icon}" class="w-4 h-4"></i>
                            ${tab.label}
                        </button>
                        `;
    }).join('')}
                </div>

                <!-- Editor Card -->
                <div class="flex-1 cyber-card p-6 rounded-xl overflow-y-auto scrollbar-thin bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 shadow-lg">
                    <div class="flex justify-between items-center mb-6">
                        <h3 class="font-bold text-lg text-slate-800 dark:text-white font-mono flex items-center gap-2">
                            <i data-lucide="edit-3" class="text-cyber-cyan"></i> 編集エリア
                        </h3>
                         <button onclick="autoGenerateMaterials()" class="text-xs bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-1.5 px-3 rounded shadow transition flex items-center gap-1">
                            <i data-lucide="sparkles" class="w-3 h-3"></i> 自動生成
                        </button>
                    </div>

                    <!-- Dynamic Editor Content based on Tab -->
                    <div class="animate-in fade-in zoom-in-95 duration-200">
                        ${renderPaperEditorContent(activeTab, o, placeholders)}
                    </div>
                </div>
            </div>

            <!-- Right: Preview Side -->
            <div class="flex-1 flex flex-col bg-slate-100 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden relative">
                <!-- Toolbar -->
                <div class="absolute top-4 right-4 z-20 flex items-center gap-2 bg-white/80 dark:bg-slate-900/80 backdrop-blur p-2 rounded-lg border border-slate-200 dark:border-slate-700 shadow-lg">
                    <div class="flex items-center gap-1 mr-2 border-r border-slate-300 dark:border-slate-700 pr-2">
                        <button onclick="window.paperPreviewScale = Math.max(0.3, window.paperPreviewScale - 0.1); renderStep();" 
                            class="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-400">
                            <i data-lucide="minus" class="w-4 h-4"></i>
                        </button>
                        <span class="text-xs font-mono w-12 text-center text-slate-600 dark:text-slate-400">${Math.round(scale * 100)}%</span>
                        <button onclick="window.paperPreviewScale = Math.min(1.5, window.paperPreviewScale + 0.1); renderStep();" 
                            class="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-400">
                            <i data-lucide="plus" class="w-4 h-4"></i>
                        </button>
                    </div>
                    <button onclick="printPapers()" class="flex items-center gap-2 px-3 py-1.5 bg-slate-800 dark:bg-white text-white dark:text-slate-900 text-xs font-bold rounded hover:opacity-90 transition">
                        <i data-lucide="printer" class="w-4 h-4"></i> 印刷
                    </button>
                </div>

                <!-- Preview Area -->
                <div class="flex-1 overflow-auto p-8 flex justify-center items-start bg-grid-pattern">
                    <div id="paper-preview-area" class="transition-transform duration-200 origin-top" style="transform: scale(${scale})">
                        <!-- Only show requested paper or all? Showing all allows print preview context, but we want focus. 
                             Let's show ALL but scroll to active one OR hide others. 
                             Hiding others is better for focus, but Print needs all. 
                             We can style handle this: Show ACTIVE, hide others visually but keep in DOM? 
                             Or just render ALL and scroll. 
                             Let's Render ALL but use CSS to dim others or just show one. 
                             Actually, for editing focus, let's SHOW ONLY ONE. 
                             BUT 'printPapers' grabs innerHTML. If we hide them, they won't print.
                             Solution: Render ALL in printPapers logic, but here show only one. 
                             Wait, printPapers grabs #paper-preview-area. 
                             So we must show all IF we want to print all. 
                             Let's show ALL but scroll/focus is tricky without custom logic.
                             Alternative: Render ONLY ACTIVE here, and printPapers renders ALL in its own window.
                             Yes, printPapers function creates a new window, it can reconstruct the HTML from data.
                             Currently printPapers uses innerHTML. I will update printPapers to render from data too.
                        -->
                        ${renderPaperPreviewContent(activeTab, p, o, rubricRows)}
                    </div>
                </div>
            </div>
        </div>
    `;
    lucide.createIcons();
}

function renderPaperEditorContent(tab, o, placeholders) {
    if (tab === 'paper1') {
        return `
            <div class="space-y-4">
                <div class="p-3 bg-cyber-cyan/10 border border-cyber-cyan/20 rounded-lg mb-4">
                    <h4 class="text-xs font-bold text-cyber-cyan mb-1">学習ガイダンス</h4>
                    <p class="text-[10px] text-slate-500 dark:text-slate-400">学習の目的や遊び方を説明する資料です。</p>
                </div>
                <div>
                    <label class="cyber-label">資料タイトル</label>
                    <input type="text" class="cyber-input w-full rounded px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white" 
                        value="${o.paper1.title}" placeholder="${placeholders.paper1.title}" 
                        oninput="projectData.onboarding.paper1.title=this.value; renderStep6Preview()">
                </div>
                <div>
                    <label class="cyber-label">内容物リスト</label>
                    <textarea class="cyber-input w-full rounded px-3 py-2 text-sm h-24 bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white" 
                        placeholder="${placeholders.paper1.contents}" 
                        oninput="projectData.onboarding.paper1.contents=this.value; renderStep6Preview()">${o.paper1.contents}</textarea>
                </div>
                <div>
                    <label class="cyber-label">遊び方説明</label>
                    <textarea class="cyber-input w-full rounded px-3 py-2 text-sm h-32 bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white" 
                        placeholder="${placeholders.paper1.howToPlay}" 
                        oninput="projectData.onboarding.paper1.howToPlay=this.value; renderStep6Preview()">${o.paper1.howToPlay}</textarea>
                </div>
            </div>
        `;
    } else if (tab === 'paper2') {
        return `
            <div class="space-y-4">
                 <div class="p-3 bg-cyber-purple/10 border border-cyber-purple/20 rounded-lg mb-4">
                    <h4 class="text-xs font-bold text-cyber-purple mb-1">導入ストーリー</h4>
                    <p class="text-[10px] text-slate-500 dark:text-slate-400">物語への没入を促す「黒い封筒」の中身です。</p>
                </div>
                <div>
                    <label class="cyber-label">資料タイトル</label>
                    <input type="text" class="cyber-input w-full rounded px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white" 
                        value="${o.paper2.title}" placeholder="${placeholders.paper2.title}" 
                        oninput="projectData.onboarding.paper2.title=this.value; renderStep6Preview()">
                </div>
                <div>
                    <label class="cyber-label">ストーリー概要</label>
                    <textarea class="cyber-input w-full rounded px-3 py-2 text-sm h-32 bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white" 
                        placeholder="${placeholders.paper2.story}" 
                        oninput="projectData.onboarding.paper2.story=this.value; renderStep6Preview()">${o.paper2.story}</textarea>
                </div>
                <div class="grid grid-cols-2 gap-3">
                    <div>
                        <label class="cyber-label">プレイヤーの役割</label>
                        <input type="text" class="cyber-input w-full rounded px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white" 
                            value="${o.paper2.role}" placeholder="${placeholders.paper2.role}" 
                            oninput="projectData.onboarding.paper2.role=this.value; renderStep6Preview()">
                    </div>
                     <div>
                        <label class="cyber-label">QRコード URL</label>
                        <input type="text" class="cyber-input w-full rounded px-3 py-2 text-sm text-cyber-cyan font-bold bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700" 
                            value="${o.paper2.qrUrl}" placeholder="https://..." 
                            oninput="projectData.onboarding.paper2.qrUrl=this.value; renderStep6Preview()">
                    </div>
                </div>
                <div>
                    <label class="cyber-label">最初のアクション</label>
                    <textarea class="cyber-input w-full rounded px-3 py-2 text-sm h-20 bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white" 
                        placeholder="${placeholders.paper2.action}" 
                        oninput="projectData.onboarding.paper2.action=this.value; renderStep6Preview()">${o.paper2.action}</textarea>
                </div>
            </div>
        `;
    } else {
        return `
            <div class="space-y-4">
                 <div class="p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-lg mb-4">
                    <h4 class="text-xs font-bold text-yellow-500 mb-1">求人チラシ</h4>
                    <p class="text-[10px] text-slate-500 dark:text-slate-400">日常の中に紛れ込ませる「ゲームへの入り口」です。</p>
                </div>
                <div>
                    <label class="cyber-label">チラシタイトル</label>
                    <input type="text" class="cyber-input w-full rounded px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white" 
                        value="${o.paper3?.title || ''}" placeholder="例: 求人チラシ" 
                        oninput="projectData.onboarding.paper3.title=this.value; renderStep6Preview()">
                </div>
                <div>
                    <label class="cyber-label">キャッチコピー (大)</label>
                    <input type="text" class="cyber-input w-full rounded px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold" 
                        value="${o.paper3?.catchphrase || ''}" placeholder="例: 急募！" 
                        oninput="projectData.onboarding.paper3.catchphrase=this.value; renderStep6Preview()">
                </div>
                <div>
                    <label class="cyber-label">募集職種 (特大)</label>
                    <input type="text" class="cyber-input w-full rounded px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-black" 
                        value="${o.paper3?.jobTitle || ''}" placeholder="例: カウンセラー募集" 
                        oninput="projectData.onboarding.paper3.jobTitle=this.value; renderStep6Preview()">
                </div>
                <div>
                    <label class="cyber-label">説明文</label>
                    <textarea class="cyber-input w-full rounded px-3 py-2 text-sm h-24 bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white" 
                        placeholder="仕事内容など..." 
                        oninput="projectData.onboarding.paper3.description=this.value; renderStep6Preview()">${o.paper3?.description || ''}</textarea>
                </div>
                <div>
                    <label class="cyber-label">検索キーワード (重要)</label>
                    <input type="text" class="cyber-input w-full rounded px-3 py-2 text-sm font-bold text-yellow-500 dark:text-yellow-400 bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700" 
                        value="${o.paper3?.searchKeyword || ''}" placeholder="例: お悩み相談室 バイト" 
                        oninput="projectData.onboarding.paper3.searchKeyword=this.value; renderStep6Preview()">
                </div>
            </div>
        `;
    }
}

function renderPaperPreviewContent(tab, p, o, rubricRows) {
    // Only render the active paper for editing focus
    if (tab === 'paper1') {
        return `
            <div class="a4-paper shadow-2xl" id="paper1-preview">
                <h1>${o.paper1.title || 'タイトル（未入力）'}</h1>
                
                <h2>1. 内容物リスト</h2>
                <p class="contents-box whitespace-pre-wrap">${o.paper1.contents || '（内容物リスト未入力）'}</p>
                
                <h2>2. 学習内容と目標</h2>
                <p><strong>テーマ:</strong> ${p.meta.title || '（未入力）'}</p>
                <p><strong>目標(After):</strong> ${p.goals.after || '（未入力）'}</p>

                <h2>3. 学びの評価 (評価表)</h2>
                <table class="rubric-table">
                    <thead>
                        <tr>
                            <th>評価項目</th>
                            <th style="color:#d97706">I: 基礎</th>
                            <th style="color:#2563eb">C: 関連</th>
                            <th style="color:#9333ea">E: 応用</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rubricRows}
                    </tbody>
                </table>

                <h2>4. 遊び方</h2>
                <p class="howto-box whitespace-pre-wrap">${o.paper1.howToPlay || '（遊び方未入力）'}</p>
            </div>
        `;
    } else if (tab === 'paper2') {
        return `
            <div class="a4-paper dark-mode shadow-2xl" id="paper2-preview">
                <h1>${o.paper2.title || 'タイトル（未入力）'}</h1>
                
                <div style="display:flex; justify-content: space-between; margin-top: 20mm;">
                    <div style="width: 65%;">
                        <h2>ストーリー</h2>
                        <p class="whitespace-pre-wrap">${o.paper2.story || '（ストーリー未入力）'}</p>
                        
                        <h2>あなたの役割</h2>
                        <p class="text-xl font-bold text-indigo-400">${o.paper2.role || '（役割未入力）'}</p>
                        
                        <h2>最初のミッション</h2>
                        <p class="whitespace-pre-wrap mission-box p-4 border-l-4 rounded">${o.paper2.action || '（アクション未入力）'}</p>
                    </div>
                    <div style="width: 30%; display:flex; flex-direction: column; align-items: center; justify-content: center;">
                        <div class="qr-container">
                            <img src="https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(o.paper2.qrUrl || 'https://example.com')}" width="150" height="150">
                        </div>
                        <p style="text-align:center; font-size: 10pt; margin-top: 5px; font-weight: bold;">START GAME</p>
                    </div>
                </div>
                
                <div class="footer" style="margin-top: 30mm; border-top: 1px dashed; padding-top: 5mm; text-align: center; font-size: 10pt;">
                    Produced by ${p.meta.author || 'EduDesigner'} | 教育ARG MAKER
                </div>
            </div>
        `;
    } else {
        return `
            <div class="a4-paper shadow-2xl" id="paper3-preview" style="background: white; color: black; border: 10px solid #fcd34d;">
                <div style="text-align: center; border-bottom: 2px solid #fcd34d; padding-bottom: 20px; margin-bottom: 30px;">
                    <h1 style="font-size: 16pt; color: #555; margin-bottom: 10px;">${o.paper3?.title || '求人チラシ'}</h1>
                </div>
                
                <div style="text-align: center; margin-bottom: 40px;">
                    <p style="font-size: 24pt; font-weight: bold; color: #d97706; margin-bottom: 20px; line-height: 1.2;">
                        ${o.paper3?.catchphrase || 'キャッチコピー'}
                    </p>
                    <h2 style="font-size: 36pt; font-weight: 900; color: #000; background: #fef3c7; display: inline-block; padding: 10px 30px; transform: rotate(-2deg);">
                        ${o.paper3?.jobTitle || '募集職種'}
                    </h2>
                </div>

                <div style="padding: 30px; background: #f9fafb; border-radius: 10px; margin-bottom: 40px;">
                    <h3 style="font-size: 18pt; border-left: 5px solid #d97706; padding-left: 15px; margin-bottom: 15px;">仕事内容</h3>
                    <p class="whitespace-pre-wrap" style="font-size: 14pt; line-height: 1.8;">${o.paper3?.description || '仕事内容の説明...'}</p>
                </div>

                <div style="text-align: center; padding: 30px; border: 3px dashed #d97706; border-radius: 20px; background: #fffbeb;">
                    <p style="font-size: 16pt; font-weight: bold; color: #d97706; margin-bottom: 10px;">応募方法</p>
                    <p style="font-size: 14pt; margin-bottom: 20px;">スマートフォンで以下のキーワードを検索してください</p>
                    
                    <div style="background: white; border: 2px solid #ccc; border-radius: 50px; padding: 15px 40px; display: inline-flex; align-items: center; gap: 15px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
                        <i data-lucide="search" style="width: 32px; height: 32px; color: #9ca3af;"></i>
                        <span style="font-size: 24pt; font-weight: bold; color: #374151;">${o.paper3?.searchKeyword || '検索キーワード'}</span>
                    </div>
                </div>
            </div>
        `;
    }
}

// Update preview elements directly to prevent focus loss
function renderStep6Preview() {
    const p = projectData;
    const o = p.onboarding;

    // Update Paper 1 Preview
    const p1Title = document.querySelector('#paper1-preview h1');
    if (p1Title) p1Title.textContent = o.paper1.title || 'タイトル（未入力）';

    const p1Contents = document.querySelector('#paper1-preview .contents-box');
    if (p1Contents) p1Contents.textContent = o.paper1.contents || '（内容物リスト未入力）';

    const p1HowTo = document.querySelector('#paper1-preview .howto-box');
    if (p1HowTo) p1HowTo.textContent = o.paper1.howToPlay || '（遊び方未入力）';

    // Update Paper 2 Preview
    const p2Title = document.querySelector('#paper2-preview h1');
    if (p2Title) p2Title.textContent = o.paper2.title || 'タイトル（未入力）';

    // Update Paper 3 Preview
    const p3Title = document.querySelector('#paper3-preview h1');
    if (p3Title) p3Title.textContent = o.paper3?.title || '求人チラシ';

    const p3Catch = document.querySelector('#paper3-preview p'); // First p is catchphrase
    if (p3Catch) p3Catch.textContent = o.paper3?.catchphrase || 'キャッチコピー';

    const p3Job = document.querySelector('#paper3-preview h2');
    if (p3Job) p3Job.textContent = o.paper3?.jobTitle || '募集職種';

    const p3Desc = document.querySelector('#paper3-preview .whitespace-pre-wrap');
    if (p3Desc) p3Desc.textContent = o.paper3?.description || '仕事内容の説明...';

    const p3Key = document.querySelector('#paper3-preview span');
    if (p3Key) p3Key.textContent = o.paper3?.searchKeyword || '検索キーワード';

    const p2Story = document.querySelector('#paper2-preview p.whitespace-pre-wrap'); // First one is story
    if (p2Story) p2Story.textContent = o.paper2.story || '（ストーリー未入力）';

    const p2Role = document.querySelector('#paper2-preview .text-indigo-400');
    if (p2Role) p2Role.textContent = o.paper2.role || '（役割未入力）';

    const p2Action = document.querySelector('#paper2-preview .mission-box');
    if (p2Action) p2Action.textContent = o.paper2.action || '（アクション未入力）';

    // QR Code update (debounced slightly or just update src)
    const qrImg = document.querySelector('#paper2-preview .qr-container img');
    if (qrImg) {
        const newUrl = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(o.paper2.qrUrl || 'https://example.com')}`;
        if (qrImg.src !== newUrl) qrImg.src = newUrl;
    }
}

function printPapers() {
    const content = document.getElementById('paper-preview-area').innerHTML;
    const win = window.open('', '', 'width=1000,height=800');
    win.document.write(`
        <html>
        <head>
            <title>Print Materials</title>
            <style>
                body { font-family: sans-serif; background: #ccc; padding: 20px; }
                .a4-paper {
                    width: 210mm; height: 297mm; background: white;
                    padding: 15mm; margin: 0 auto 10mm auto;
                    box-shadow: 0 0 10px rgba(0,0,0,0.1);
                    page-break-after: always;
                    box-sizing: border-box;
                }
                .a4-paper:last-child { page-break-after: avoid; }
                h1 { font-size: 24pt; font-weight: bold; margin-bottom: 10mm; text-align: center; border-bottom: 2px solid #333; padding-bottom: 5mm; }
                h2 { font-size: 16pt; font-weight: bold; margin-top: 8mm; margin-bottom: 4mm; border-left: 5px solid #6366f1; padding-left: 3mm; }
                h3 { font-size: 12pt; font-weight: bold; margin-top: 5mm; margin-bottom: 2mm; }
                p { margin-bottom: 4mm; text-align: justify; line-height: 1.6; font-size: 11pt; }
                .whitespace-pre-wrap { white-space: pre-wrap; }
                .rubric-table { width: 100%; border-collapse: collapse; margin-top: 5mm; font-size: 9pt; }
                .rubric-table th, .rubric-table td { border: 1px solid #333; padding: 2mm; }
                .rubric-table th { background-color: #f0f0f0; text-align: center; }
                
                /* Dark Mode Styles for Print */
                .a4-paper.dark-mode {
                    background-color: #0f172a !important;
                    color: #e2e8f0 !important;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                }
                .a4-paper.dark-mode h1 { border-bottom-color: #e2e8f0; }
                .a4-paper.dark-mode h2 { border-left-color: #818cf8; }
                .a4-paper.dark-mode .qr-container { background-color: white; padding: 10px; border: 4px solid #e2e8f0; }
                .a4-paper.dark-mode .mission-box { background-color: #1e293b; border-left: 4px solid #818cf8; color: #e2e8f0; padding: 1rem; }
                .a4-paper.dark-mode .footer { border-top-color: #475569; color: #64748b; }
                
                .text-xl { font-size: 1.25rem; }
                .font-bold { font-weight: 700; }
                .text-indigo-400 { color: #818cf8; }
                
                @media print {
                    body { background: none; padding: 0; }
                    .a4-paper { box-shadow: none; margin: 0; width: 100%; height: 100%; }
                    @page { size: A4; margin: 0; }
                }
            </style>
        </head>
        <body>
            ${content}
            <script>
                // Wait for images to load if any, then print
                window.onload = function() { 
                    setTimeout(() => {
                        window.print(); 
                        // window.close(); // Keep open to verify if needed, or close after print
                    }, 500);
                }
            <\/script>
        </body>
        </html>
    `);
    win.document.close(); // Important for onload to fire
    win.focus();
}


// --- STEP 5: Build (Old Step 7) ---
// ==========================================================================
// Step 5: Build & Output (ビルド・出力)
// ==========================================================================
// 作成したゲームデータをHTMLファイルとして書き出します。
// 最終確認と、Gemini APIモデルの設定もここで行います。
function renderBuildScreen(container) {
    container.innerHTML = `
        <div class="flex flex-col items-center justify-center h-full text-center max-w-lg mx-auto">
            <div class="bg-cyber-cyan/10 p-8 rounded-full mb-8 border border-cyber-cyan/30 shadow-[0_0_30px_rgba(6,182,212,0.2)]">
                <i data-lucide="package" class="w-16 h-16 text-cyber-cyan"></i>
            </div>
            <h2 class="text-3xl font-bold text-slate-800 dark:text-white mb-4 font-mono tracking-tight">ビルド準備完了 (BUILD READY)</h2>
            <p class="text-slate-500 dark:text-slate-400 mb-10 leading-relaxed">
                ゲームの設定が完了しました。AI自動採点エンジンを搭載した単一のHTMLファイルを生成します。
            </p>
            
            <button type="button" onclick="downloadGame()" class="cyber-button-primary text-lg px-10 py-4 shadow-xl">
                <span class="flex items-center gap-3">
                    <i data-lucide="download"></i> ゲームをダウンロード (.html)
                </span>
            </button>

            <div class="mt-12 p-6 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-lg text-left w-full max-w-md backdrop-blur-sm shadow-sm">
                <h4 class="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3 border-b border-slate-200 dark:border-slate-800 pb-2">ビルド情報 (Build Manifest)</h4>
                <div class="space-y-2 text-sm font-mono text-slate-600 dark:text-slate-300">
                    <div class="flex justify-between"><span>ノード数:</span> <span class="text-cyber-cyan">${projectData.nodes.length}</span></div>
                    <div class="flex justify-between"><span>AI実装:</span> <span class="${projectData.nodes.some(n => n.type === 'chat' && n.chatMode === 'ai') ? 'text-green-500 dark:text-green-400' : 'text-slate-500 dark:text-slate-600'}">${projectData.nodes.some(n => n.type === 'chat' && n.chatMode === 'ai') ? 'あり (ACTIVE)' : 'なし (INACTIVE)'}</span></div>
                    <div class="flex justify-between"><span>評価項目数:</span> <span>${projectData.ice.rubricMatrix ? projectData.ice.rubricMatrix.length : 0}</span></div>
                    <div class="flex justify-between"><span>推定サイズ:</span> <span>~35KB</span></div>
                </div>
            </div>
        </div>
    `;
    lucide.createIcons();
}
// ... (Data Manipulation & Game Logic Functions remain same as before) ...

// --- DATA MANIPULATION ---

function selectNode(id) {
    selectedNodeId = id;
    previewChatHistory = []; // Reset history on node change
    renderStep();
}

function addNode() {
    const newId = `n${Date.now().toString().slice(-4)}`;
    projectData.nodes.push({ id: newId, type: 'search', title: 'New Scene', next: '' });
    selectedNodeId = newId;
    renderStep();
}

function moveNode(index, direction) {
    if (direction === -1 && index > 0) {
        // Move Up
        const temp = projectData.nodes[index];
        projectData.nodes[index] = projectData.nodes[index - 1];
        projectData.nodes[index - 1] = temp;
    } else if (direction === 1 && index < projectData.nodes.length - 1) {
        // Move Down
        const temp = projectData.nodes[index];
        projectData.nodes[index] = projectData.nodes[index + 1];
        projectData.nodes[index + 1] = temp;
    }
    renderStep();
}

function deleteNode(id) {
    if (projectData.nodes.length <= 1) {
        showToast('最後のノードは削除できません', 'warning');
        return;
    }
    projectData.nodes = projectData.nodes.filter(n => n.id !== id);
    selectedNodeId = projectData.nodes[0].id;
    renderStep();
}

function updateNodeField(id, key, value) {
    const node = projectData.nodes.find(n => n.id === id);
    if (node) {
        node[key] = value;
        updatePreview(); // Real-time update
    }
}

function updateNodeType(id, newType) {
    const node = projectData.nodes.find(n => n.id === id);
    if (node) {
        node.type = newType;
        // Add default fields if missing logic here...
        renderStep();
    }
}

// --- PREVIEW LOGIC (SIMULATED OS UI) ---

function updatePreview() {
    const screen = document.getElementById('preview-screen');

    // Special preview for Step 3 - Mission Builder
    if (currentStep === 3 && window.step3ActiveTab !== 'nodes') {
        renderMissionPreview(screen);
        return;
    }

    const node = projectData.nodes.find(n => n.id === selectedNodeId);
    if (!node) return;

    // Date/Time Formatting for Preview
    const now = new Date();
    const timeStr = now.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    // For date, keeping it slightly stylized or localized
    const dateStr = now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

    // Common OS Header
    const header = `
        <div class="h-6 bg-transparent flex justify-between items-center px-4 pt-1 z-20 absolute w-full top-1 text-xs font-bold ${node.type === 'os_home' ? 'text-white' : 'text-black'}">
            <span>${timeStr}</span>
            <div class="flex gap-1">
                <i data-lucide="wifi" class="w-3 h-3"></i>
                <i data-lucide="battery" class="w-3 h-3"></i>
            </div>
        </div>
    `;

    let content = '';

    // Render content based on type
    if (node.type === 'opening') {
        content = `
            <div class="h-full w-full bg-black flex flex-col items-center justify-center p-8 text-center">
                <div class="text-white font-mono text-sm leading-loose mb-8">
                    ${(node.text || '物語が始まります...').split('').map((char, i) =>
            `<span style="animation: fadeIn 0.1s forwards; animation-delay: ${i * 0.05}s; opacity: 0;">${char}</span>`
        ).join('')}
                </div>
                <button class="px-6 py-2 border border-white/30 text-white text-xs tracking-widest hover:bg-white/10 transition opacity-0" style="animation: fadeIn 1s forwards; animation-delay: ${(node.text || '').length * 0.05 + 0.5}s">
                    ${node.buttonText || 'START'}
                </button>
                <style>
                    @keyframes fadeIn { to { opacity: 1; } }
                </style>
            </div>
        `;
    } else if (node.type === 'os_home') {
        content = `
            <div class="h-full w-full mesh-bg flex flex-col pt-12 relative overflow-hidden">
                 <!-- Status Bar Background Blur for readability -->
                 <div class="absolute top-0 w-full h-8 bg-black/10 backdrop-blur-[2px] z-10"></div>
                 
                 <!-- Main App Grid -->
                 <div class="flex-1 grid grid-cols-4 content-start gap-x-4 gap-y-6 p-6">
                    ${['mail', 'browser', 'calendar', 'camera', 'photos', 'maps', 'notes', 'settings'].map(icon => `
                        <div class="flex flex-col items-center gap-1 group cursor-pointer transition transform hover:scale-105 active:scale-95">
                            <div class="w-[58px] h-[58px] bg-white/20 backdrop-blur-md border border-white/30 rounded-[16px] flex items-center justify-center text-white shadow-lg shadow-black/5 group-hover:bg-white/30 transition">
                                <i data-lucide="${icon === 'browser' ? 'globe' : icon}" class="w-7 h-7 drop-shadow-sm"></i>
                            </div>
                            <span class="text-[10px] font-medium text-white tracking-wide drop-shadow-md">${icon.charAt(0).toUpperCase() + icon.slice(1)}</span>
                        </div>
                    `).join('')}
                </div>

                <!-- Dock Area -->
                <div class="p-4 pb-8 mb-2 mx-4">
                    <div class="bg-white/20 backdrop-blur-xl border border-white/20 rounded-[28px] p-4 flex justify-around items-center shadow-[0_8px_32px_rgba(0,0,0,0.2)]">
                         ${['phone', 'message-circle', 'search', 'music'].map(icon => `
                            <div class="flex flex-col items-center group cursor-pointer transition transform hover:scale-110 active:scale-95">
                                <div class="w-[58px] h-[58px] ${icon === 'phone' ? 'bg-green-500/90' : icon === 'message-circle' ? 'bg-green-400/90' : 'bg-white/20'} backdrop-blur-md border border-white/20 rounded-[16px] flex items-center justify-center text-white shadow-lg">
                                    <i data-lucide="${icon}" class="w-7 h-7 ${['phone', 'message-circle'].includes(icon) ? 'text-white' : 'text-white'} drop-shadow-sm"></i>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>
        `;
    } else if (node.type === 'search') {
        content = `
            <div class="bg-white h-full flex flex-col pt-8">
                <div class="flex flex-col items-center mt-20 px-6">
                    <h1 class="text-3xl font-bold text-slate-700 mb-6"><span class="text-blue-500">G</span>oogle</h1>
                    <div class="w-full h-12 rounded-full border border-slate-300 shadow-sm flex items-center px-4 gap-2">
                        <i data-lucide="search" class="text-slate-400 w-5 h-5"></i>
                        <span class="text-slate-400">${node.query || '検索...'}</span>
                    </div>
                    <div class="mt-8 bg-blue-50 text-blue-800 p-4 rounded text-sm w-full border border-blue-100">
                        <strong>ヒント:</strong> ${node.hint || '...'}
                    </div>
                </div>
            </div>
        `;
    } else if (node.type === 'web') {
        content = `
            <div class="bg-white h-full flex flex-col pt-8">
                <div class="bg-slate-100 border-b p-2 text-xs text-center flex items-center justify-center gap-2 text-slate-500">
                    <i data-lucide="lock" class="w-3 h-3"></i> ${node.url || 'website.com'}
                </div>
                <div class="flex-1 overflow-y-auto text-slate-800">
                    ${node.html || 'No Content'}
                </div>
            </div>
        `;
    } else if (node.type === 'form') {
        content = `
            <div class="bg-white h-full flex flex-col pt-8">
                <div class="bg-slate-100 border-b p-2 text-xs text-center flex items-center justify-center gap-2 text-slate-500">
                    <i data-lucide="lock" class="w-3 h-3"></i> form.secure.net
                </div>
                <div class="flex-1 overflow-y-auto p-6 text-slate-800">
                    <h1 class="text-xl font-bold mb-2">${node.title || 'Application Form'}</h1>
                    <p class="text-sm text-slate-600 mb-6">${node.description || 'Please fill out the form.'}</p>
                    
                    <div class="space-y-4">
                        <div>
                            <label class="block text-xs font-bold text-slate-500 mb-1">お名前 (Name)</label>
                            <input type="text" class="w-full border border-slate-300 rounded p-2 text-sm bg-slate-50" disabled value="山田 太郎">
                        </div>
                        <div>
                            <label class="block text-xs font-bold text-slate-500 mb-1">志望動機 (Reason)</label>
                            <textarea class="w-full border border-slate-300 rounded p-2 text-sm bg-slate-50 h-24" disabled>貴塾の教育理念に共感し...</textarea>
                        </div>
                        <button class="w-full bg-blue-600 text-white font-bold py-3 rounded shadow mt-4 opacity-50 cursor-not-allowed">
                            ${node.submitText || 'Submit'}
                        </button>
                    </div>
                </div>
            </div>
        `;
    } else if (node.type === 'phone') {
        content = `
            <div class="bg-slate-100 dark:bg-slate-900 h-full flex flex-col items-center pt-24 text-slate-800 dark:text-white relative overflow-hidden">
                <div class="w-24 h-24 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center mb-4">
                    <i data-lucide="user" class="w-10 h-10 text-slate-500 dark:text-slate-400"></i>
                </div>
                <h2 class="text-2xl font-light">${node.caller || 'Unknown'}</h2>
                <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">モバイル音声通話...</p>
                
                <div class="absolute bottom-20 w-full flex justify-around px-12">
                    <div class="flex flex-col items-center gap-2">
                        <div class="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center animate-pulse shadow-lg shadow-red-500/30">
                            <i data-lucide="phone-off" class="w-8 h-8 text-white"></i>
                        </div>
                        <span class="text-xs">拒否</span>
                    </div>
                    <div class="flex flex-col items-center gap-2">
                        <div class="w-16 h-16 rounded-full bg-green-500 flex items-center justify-center animate-bounce shadow-lg shadow-green-500/30">
                            <i data-lucide="phone" class="w-8 h-8 text-white"></i>
                        </div>
                        <span class="text-xs">応答</span>
                    </div>
                </div>
            </div>
        `;
    } else if (node.type === 'email') {
        content = `
            <div class="bg-white h-full flex flex-col pt-8">
                <div class="bg-slate-50 border-b px-4 py-3">
                    <div class="flex justify-between items-center mb-2">
                        <span class="text-blue-600 text-sm">受信トレイ (1)</span>
                        <span class="text-xs text-slate-400">編集</span>
                    </div>
                    <h1 class="font-bold text-xl text-slate-900">Mail</h1>
                </div>
                <div class="p-4 border-b border-slate-100 bg-blue-50/50">
                    <div class="flex justify-between mb-1">
                        <span class="font-bold text-sm text-slate-900">${node.sender || 'Sender'}</span>
                        <span class="text-xs text-slate-400">今</span>
                    </div>
                    <div class="font-bold text-sm mb-1 text-slate-900">${node.subject || 'Subject'}</div>
                    <div class="text-xs text-slate-500 line-clamp-2">${node.body || 'Body text...'}</div>
                </div>
                <div class="p-4 bg-white flex-1">
                    <p class="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">${node.body}</p>
                    ${node.linkText ? `<button class="mt-4 w-full bg-blue-600 text-white py-2 rounded font-bold text-sm">${node.linkText}</button>` : ''}
                </div>
            </div>
        `;
    } else if (node.type === 'chat') {
        const initialMsg = node.messages && node.messages[0] ? node.messages[0] : { text: "こんにちは" };
        const isAI = node.chatMode === 'ai';
        const isRule = node.chatMode === 'rule';

        // Merge initial message with local preview history if empty
        if (previewChatHistory.length === 0) {
            if (initialMsg.text) {
                previewChatHistory.push({ sender: 'them', text: initialMsg.text });
            }
            if (node.initialImage) {
                previewChatHistory.push({ sender: 'them', image: node.initialImage });
            }
        }

        const apiKeyField = isAI && !node.apiKey ? '<div class="px-3 py-1 bg-yellow-100 text-[10px] text-yellow-700 mb-2">Preview: API Key required</div><input type="password" id="preview-api-key" placeholder="Enter Gemini API Key here for Preview" class="w-full border p-1 mb-2 rounded text-xs">' : '';

        // Generate bubbles HTML
        let bubblesHtml = previewChatHistory.map(m => {
            let content = '';
            if (m.image) {
                content = `<img src="${m.image}" class="rounded-lg max-w-full h-auto mb-1 border border-slate-200">`;
            } else if (m.text) {
                // Split text by newline and create separate bubbles
                const lines = m.text.split('\n');
                return lines.map(line => {
                    if (!line.trim()) return '';
                    return `
                        <div class="flex gap-2 ${m.sender === 'me' ? 'flex-row-reverse' : ''} mb-1 animate-in fade-in slide-in-from-bottom-1 duration-200">
                             ${m.sender !== 'me'
                            ? `<div class="w-8 h-8 rounded-full bg-gradient-to-br from-purple-400 to-pink-500 shadow-sm flex-shrink-0 self-end mb-1 overflow-hidden flex items-center justify-center">
                                    ${(node.partner === projectData.character.name && projectData.character.icon)
                                ? `<img src="${projectData.character.icon}" class="w-full h-full object-cover">`
                                : (node.partner ? node.partner.charAt(0) : '')}
                                   </div>`
                            : ''}
                            <div class="px-3.5 py-2 rounded-2xl shadow-sm text-sm max-w-[75%] leading-relaxed ${m.sender === 'me' ? 'bg-[#007AFF] text-white rounded-br-sm' : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm border border-slate-100 dark:border-slate-700'}">
                                ${line}
                            </div>
                        </div>
                    `;
                }).join('');
            }

            return content;
        }).join('');

        content = `
            <div class="h-full bg-slate-50 dark:bg-slate-900 flex flex-col pt-10 relative overflow-hidden">
                 <!-- Background Blur Effect -->
                 <div class="absolute inset-0 bg-blue-500/5 dark:bg-blue-900/10 pointer-events-none"></div>

                 <!-- Glass Header -->
                 <div class="absolute top-0 w-full z-20 bg-white/70 dark:bg-slate-900/70 backdrop-blur-xl border-b border-white/20 dark:border-white/10 pt-10 pb-3 px-4 shadow-sm flex items-center gap-3">
                    <button class="text-blue-500 flex items-center gap-1 text-sm font-medium hover:opacity-70 transition">
                        <i data-lucide="chevron-left" class="w-6 h-6"></i>
                    </button>
                    <div class="w-9 h-9 rounded-full bg-gradient-to-br from-purple-400 to-pink-500 flex items-center justify-center text-white text-xs font-bold shadow-inner overflow-hidden">
                        ${(node.partner === projectData.character.name && projectData.character.icon)
                ? `<img src="${projectData.character.icon}" class="w-full h-full object-cover">`
                : (node.partner ? node.partner.charAt(0) : 'U')}
                    </div>
                    <div class="flex-1 flex flex-col justify-center">
                        <span class="font-bold text-sm text-slate-800 dark:text-white leading-tight">${node.partner}</span>
                        <span class="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">Active now</span>
                    </div>
                    ${isAI ? '<div class="px-2 py-0.5 bg-purple-100 dark:bg-purple-900/50 rounded-full border border-purple-200 dark:border-purple-700"><span class="text-[10px] font-bold text-purple-600 dark:text-purple-300 flex items-center gap-1"><i data-lucide="sparkles" class="w-3 h-3"></i> AI</span></div>' : ''}
                    ${isRule ? '<div class="px-2 py-0.5 bg-blue-100 dark:bg-blue-900/50 rounded-full border border-blue-200 dark:border-blue-700"><span class="text-[10px] font-bold text-blue-600 dark:text-blue-300">BOT</span></div>' : ''}
                 </div>

                 <!-- Chat Area -->
                 <div id="preview-chat-messages" class="flex-1 p-4 pt-20 overflow-y-auto space-y-4 pb-20 scrollbar-hide">
                    ${apiKeyField}
                    <div class="text-center py-4 text-xs text-slate-400 font-medium">Today ${new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}</div>
                    ${bubblesHtml}
                 </div>

                 <!--Glass Input Area-- >
                        <div class="absolute bottom-0 w-full p-3 bg-white/75 dark:bg-slate-900/75 backdrop-blur-xl border-t border-white/20 dark:border-white/10 flex items-end gap-2 z-20 pb-6">
                            <button class="p-2 text-slate-400 hover:text-blue-500 transition"><i data-lucide="plus" class="w-6 h-6"></i></button>
                            <div class="flex-1 bg-white/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl flex items-center px-3 py-1 focus-within:ring-2 focus-within:ring-blue-500/50 transition">
                                <input type="text" id="preview-chat-input" class="w-full bg-transparent border-none text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:ring-0 py-2 h-auto max-h-24 resize-none" placeholder="メッセージ" onkeypress="if(event.key === 'Enter') previewChatSend()">
                                    <button class="ml-1 p-1 text-slate-400 hover:text-blue-500"><i data-lucide="mic" class="w-4 h-4"></i></button>
                            </div>
                            <button onclick="previewChatSend()" class="w-10 h-10 rounded-full bg-[#007AFF] flex items-center justify-center text-white hover:bg-blue-600 transition shadow-lg hover:shadow-blue-500/30 active:scale-95">
                                <i data-lucide="arrow-up" class="w-5 h-5 font-bold"></i>
                            </button>
                        </div>
            </div >
            `;
    } else if (node.type === 'result') {
        // Mock Data for Preview
        const mockScore = 80;
        const mockMax = 100;
        const percentage = 80;
        const isPass = true;
        const careerResult = { title: "昇格辞令", msg: "素晴らしい成果です。あなたのランクをアップグレードします。", sub: "PROMOTION", color: "bg-gradient-to-br from-emerald-400 to-green-600", icon: "award" };
        const mockSlides = [
            { color: "bg-gradient-to-br from-orange-400 to-amber-600", content: '<div class="flex flex-col items-center justify-center h-full text-center p-8"><div class="text-xs font-bold tracking-widest border border-white/30 rounded-full px-3 py-1 mb-8 uppercase">Year in Review</div><h2 class="text-4xl font-bold leading-relaxed mb-4">あなたの結果を<br>振り返ってみましょう。</h2><i data-lucide="play-circle" class="w-16 h-16 opacity-80 mt-8"></i></div>' },
            { color: careerResult.color, content: `<div class="flex flex-col items-center justify-center h-full text-center p-8"><div class="bg-white/20 p-6 rounded-full mb-8"><i data-lucide="${careerResult.icon}" class="w-16 h-16 text-white"></i></div><div class="bg-black/20 text-white text-xs font-bold px-4 py-1 rounded-full mb-4">${careerResult.sub}</div><h2 class="text-5xl font-black mb-6 tracking-tighter">${careerResult.title}</h2><p class="text-lg font-medium opacity-90 leading-relaxed">${careerResult.msg}</p></div>` },
            { color: "bg-gradient-to-br from-violet-500 to-purple-700", content: `<div class="flex flex-col items-center justify-center h-full text-center p-8"><h3 class="text-lg font-bold opacity-80 mb-8">あなたの学びの点数</h3><div class="relative mb-8"><div class="text-7xl font-black">${mockScore}</div><span class="text-xl opacity-70">/ ${mockMax}</span></div><div class="text-2xl font-bold">Good Job!</div><div class="text-xs mt-4 opacity-70">※プレビュー用ダミーデータ</div></div>` }
        ];

        // Store mock slides globally for preview nav
        window.previewSlidesData = mockSlides;
        if (typeof window.previewCurrentSlide === 'undefined') window.previewCurrentSlide = 0;

        const current = window.previewSlidesData[window.previewCurrentSlide] || window.previewSlidesData[0];

        content = `
            <div id="result-preview-container" class="absolute inset-0 z-[100] text-white overflow-hidden font-sans select-none ${current.color}">
                 <div class="absolute top-4 left-0 w-full flex gap-1 px-2 z-20">
                    ${mockSlides.map((_, i) => `<div class="h-1 flex-1 bg-white/30 rounded-full overflow-hidden"><div class="h-full bg-white transition-all duration-300" style="width: ${i <= window.previewCurrentSlide ? '100%' : '0%'}"></div></div>`).join('')}
                 </div>
                 <div class="absolute inset-0 z-10 flex">
                    <div class="w-1/3 h-full cursor-pointer hover:bg-white/5" onclick="previewPrevSlide()"></div>
                    <div class="w-2/3 h-full cursor-pointer hover:bg-white/5" onclick="previewNextSlide()"></div>
                 </div>
                 <div class="relative z-0 w-full h-full animate-in fade-in duration-500">
                    ${current.content}
                 </div>
                 <div class="absolute bottom-4 w-full text-center text-[10px] opacity-50 pointer-events-none">
                    Preview Mode (Tap Left/Right)
                 </div>
            </div>
        `;
    } else {
        content = `< div class="h-full flex items-center justify-center bg-slate-50 text-slate-400" > Preview not detailed for type: ${node.type}</div > `;
    }

    screen.innerHTML = header + content;
    lucide.createIcons();

    // Auto scroll preview
    if (node.type === 'chat') {
        const el = document.getElementById('preview-chat-messages');
        if (el) el.scrollTop = el.scrollHeight;
    }
}

// --- Mission Preview for Step 3 ---
function renderMissionPreview(screen) {
    const char = projectData.character;
    const mission = projectData.missions.find(m => m.id === selectedMissionId) || projectData.missions[0];
    const activeTab = window.step3ActiveTab || 'character';

    const timeStr = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });

    let content = '';

    if (activeTab === 'character') {
        // Character Profile Preview
        content = `
            <div class="h-full w-full mesh-bg flex flex-col relative overflow-hidden">
                <!-- Header -->
                <div class="h-6 flex justify-between items-center px-4 pt-1 text-xs font-bold text-slate-500 dark:text-white/70 z-20">
                    <span>${timeStr}</span>
                    <div class="flex gap-1">
                        <i data-lucide="wifi" class="w-3 h-3"></i>
                        <i data-lucide="battery" class="w-3 h-3"></i>
                    </div>
                </div>
                
                <!-- Decorative Background -->
                <div class="absolute inset-0 opacity-5 pointer-events-none">
                    <div class="absolute top-20 left-10 w-32 h-32 border border-slate-400 dark:border-white rounded-full"></div>
                    <div class="absolute bottom-40 right-5 w-24 h-24 border border-slate-400/50 dark:border-white/50 rounded-full"></div>
                </div>
                
                <!-- Character Card -->
                <div class="flex-1 flex flex-col items-center justify-center px-6 relative z-10">
                    <div class="w-24 h-24 rounded-full bg-gradient-to-br from-purple-400 to-pink-500 flex items-center justify-center mb-4 shadow-lg shadow-purple-500/30 ring-4 ring-white/20">
                        ${char.icon ? `<img src="${char.icon}" class="w-full h-full object-cover rounded-full">` : `<i data-lucide="user" class="w-12 h-12 text-white"></i>`}
                    </div>
                    
                    <h2 class="text-2xl font-bold text-slate-800 dark:text-white mb-1 shadow-black/5 drop-shadow-sm">${char.name || '名前未設定'}</h2>
                    <p class="text-sm text-purple-600 dark:text-purple-300 mb-4 font-medium">${char.age || '年齢未設定'}</p>
                    
                    <div class="w-full bg-white/60 dark:bg-black/20 backdrop-blur-md rounded-2xl p-5 space-y-4 shadow-lg ring-1 ring-black/5 dark:ring-white/10">
                        <div class="text-xs">
                            <span class="text-purple-600 dark:text-purple-300 font-bold uppercase tracking-wider block mb-1">所在</span>
                            <span class="text-slate-700 dark:text-white/90 text-sm font-medium">${char.location || '未設定'}</span>
                        </div>
                        <div class="text-xs">
                            <span class="text-purple-600 dark:text-purple-300 font-bold uppercase tracking-wider block mb-1">性格</span>
                            <span class="text-slate-700 dark:text-white/90 text-sm font-medium">${char.personality || '未設定'}</span>
                        </div>
                        <div class="text-xs">
                            <span class="text-purple-600 dark:text-purple-300 font-bold uppercase tracking-wider block mb-1">特徴</span>
                            <span class="text-slate-700 dark:text-white/90 text-sm font-medium">${char.specialTrait || '未設定'}</span>
                        </div>
                    </div>
                </div>
            </div>
            `;
    } else if (activeTab === 'missions') {
        // Mission Chat Preview
        const levelColor = mission.iceLevel === 'I' ? 'orange' : mission.iceLevel === 'C' ? 'cyan' : 'purple';
        const levelBg = mission.iceLevel === 'I' ? 'from-orange-600 to-red-600' : mission.iceLevel === 'C' ? 'from-cyan-600 to-blue-600' : 'from-purple-600 to-pink-600';

        content = `
            <div class="h-full w-full mesh-bg flex flex-col relative overflow-hidden">
                <!-- Header -->
                <div class="h-6 flex justify-between items-center px-4 pt-1 text-xs font-bold text-slate-500 dark:text-white/70 z-20">
                    <span>${timeStr}</span>
                    <div class="flex gap-1">
                        <i data-lucide="wifi" class="w-3 h-3"></i>
                        <i data-lucide="battery" class="w-3 h-3"></i>
                    </div>
                </div>
                
                <!-- Chat Header -->
                <div class="bg-white/70 dark:bg-black/30 backdrop-blur-md p-3 shadow-sm flex items-center gap-3 border-b border-white/20 dark:border-white/10 z-10">
                    <div class="w-10 h-10 rounded-full bg-gradient-to-br ${levelBg} flex items-center justify-center shadow-md">
                        <span class="text-white font-bold text-sm">${mission.iceLevel}</span>
                    </div>
                    <div class="flex-1">
                        <div class="font-bold text-slate-800 dark:text-white text-sm">${char.name || 'キャラクター'}</div>
                        <div class="text-[10px] text-${levelColor}-600 dark:text-${levelColor}-300 font-mono font-medium">${mission.name || 'ミッション名未設定'}</div>
                    </div>
                </div>
                
                <!-- Chat Area -->
                <div class="flex-1 p-4 overflow-y-auto space-y-4">
                    <!-- Situation Card -->
                    <div class="bg-gradient-to-r from-slate-800/90 to-slate-700/90 backdrop-blur rounded-xl p-3 text-white text-xs shadow-md border border-white/10">
                        <div class="flex items-center gap-2 mb-2">
                            <i data-lucide="map-pin" class="w-3 h-3 text-yellow-400"></i>
                            <span class="font-bold text-yellow-400">状況</span>
                        </div>
                        <p class="text-white/90 leading-relaxed font-medium">${mission.situation || '状況が設定されていません'}</p>
                    </div>
                    
                    <!-- Character SOS Message -->
                    <div class="flex gap-2 animate-in fade-in slide-in-from-bottom-2 duration-300">
                        <div class="w-8 h-8 rounded-full bg-gradient-to-br ${levelBg} flex items-center justify-center flex-shrink-0 shadow-sm mt-1">
                            <i data-lucide="user" class="w-4 h-4 text-white"></i>
                        </div>
                        <div class="flex-1">
                            <div class="bg-white/90 dark:bg-slate-800/90 backdrop-blur rounded-2xl rounded-tl-none p-3 shadow-sm border border-slate-200 dark:border-slate-700">
                                <p class="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">${mission.characterSOS || 'SOSメッセージが設定されていません'}</p>
                            </div>
                            <div class="text-[10px] text-slate-500 dark:text-slate-400 mt-1 ml-2 font-medium">SOS • 助けを求めています</div>
                        </div>
                    </div>
                    
                    <!-- Expected Action Hint -->
                    <div class="bg-blue-50/80 dark:bg-blue-900/40 backdrop-blur border border-blue-200 dark:border-blue-700 rounded-xl p-3 shadow-sm">
                        <div class="flex items-center gap-2 mb-1">
                            <i data-lucide="lightbulb" class="w-3 h-3 text-blue-500 dark:text-blue-300"></i>
                            <span class="text-[10px] font-bold text-blue-600 dark:text-blue-300">期待されるアクション</span>
                        </div>
                        <p class="text-xs text-blue-800 dark:text-blue-200 font-medium">${mission.advisorAction || '（未設定）'}</p>
                    </div>
                </div>
                
                <!-- Input Area -->
                <div class="p-3 bg-white/70 dark:bg-black/40 backdrop-blur-md border-t border-white/20 dark:border-white/10 flex gap-2 z-10">
                    <input type="text" class="flex-1 bg-white/50 dark:bg-white/10 border border-slate-300 dark:border-white/20 rounded-full px-4 py-2 text-sm text-slate-800 dark:text-white placeholder-slate-500 dark:placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-${levelColor}-500 transition" placeholder="助言を入力..." disabled>
                    <button class="bg-${levelColor}-500 text-white rounded-full p-2 w-9 h-9 flex items-center justify-center shadow-lg hover:bg-${levelColor}-600 transition">
                        <i data-lucide="send" class="w-4 h-4"></i>
                    </button>
                </div>
            </div>
            `;

    } else {
        // Default - show node preview
        const node = projectData.nodes.find(n => n.id === selectedNodeId);
        content = `
            <div class="h-full w-full mesh-bg flex items-center justify-center">
                <div class="text-center text-slate-500 dark:text-white/60 bg-white/30 dark:bg-black/30 backdrop-blur-md p-6 rounded-3xl border border-white/20 shadow-xl">
                    <i data-lucide="git-branch" class="w-12 h-12 mx-auto mb-3 opacity-80"></i>
                    <p class="text-sm font-bold">シーンプレビュー</p>
                    <p class="text-xs mt-1 font-mono opacity-80">${node ? node.title : '選択なし'}</p>
                </div>
            </div>
            `;
    }

    screen.innerHTML = content;
    lucide.createIcons();
}

// --- PREVIEW INTERACTIVITY ---

async function previewChatSend() {
    const inputEl = document.getElementById('preview-chat-input');
    const text = inputEl.value;
    if (!text) return;

    const node = projectData.nodes.find(n => n.id === selectedNodeId);
    if (!node) return;

    // Add user message to preview
    previewChatHistory.push({ sender: 'me', text: text });
    inputEl.value = '';
    updatePreview();

    let replyText = "...";

    if (node.chatMode === 'simple') {
        replyText = "(シナリオ進行モード: ここで次のシーンへ遷移します)";
    }
    else if (node.chatMode === 'rule') {
        const rules = typeof node.rules === 'string' ? JSON.parse(node.rules || '[]') : (node.rules || []);
        const match = rules.find(r => text.includes(r.key));
        replyText = match ? match.res : "なるほど、他には？";
    }
    else if (node.chatMode === 'ai') {
        // Fetch API Key from Node settings OR Preview input
        let key = node.apiKey;
        const previewKeyInput = document.getElementById('preview-api-key');
        if (!key && previewKeyInput) key = previewKeyInput.value;

        if (!key) {
            replyText = "[System] APIキーが設定されていません。ノード設定またはプレビュー入力欄に入力してください。";
        } else {
            try {
                // Loading indicator
                previewChatHistory.push({ sender: 'them', text: "..." });
                updatePreview();

                const model = node.modelName || 'gemini-2.5-flash';

                // Build Dynamic System Prompt
                const finalSystemPrompt = generateIceSystemPrompt(node);

                const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [
                            { role: "user", parts: [{ text: finalSystemPrompt + "\n\nUser says: " + text }] }
                        ]
                    })
                });
                const data = await response.json();
                // Remove loading ...
                previewChatHistory.pop();

                if (data.error) {
                    replyText = "API Error: " + data.error.message;
                } else {
                    let rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "Error: No response";
                    if (rawText.includes('[[END]]')) {
                        rawText = rawText.replace('[[END]]', '').trim() + " (終了シグナル検知: プレビューではここまで)";
                    }
                    replyText = rawText;
                }
            } catch (e) {
                previewChatHistory.pop();
                replyText = "Network Error: " + e.message;
            }
        }
    }

    // Simulate delay
    setTimeout(() => {
        previewChatHistory.push({ sender: 'them', text: replyText });
        updatePreview();
    }, 500);
}

// --- ゲームビルド (STEP 5) ---

// 実行可能なHTMLファイルを生成してダウンロードする
// Epic Download with Animation - エピックなダウンロード演出
function downloadGame() {
    const overlay = document.getElementById('download-overlay');
    const percentEl = document.getElementById('download-percent');
    const statusEl = document.getElementById('download-status');
    const progressRing = document.getElementById('download-progress-ring');
    const progressBar = document.getElementById('download-progress-bar');
    const bgBlocks = document.getElementById('download-bg-blocks');

    if (!overlay) {
        // Fallback to simple download if overlay doesn't exist
        downloadGameSimple();
        return;
    }

    // Show overlay
    overlay.classList.remove('hidden');

    // Create animated background blocks
    createBackgroundBlocks(bgBlocks);

    // Animation state
    let progress = 0;
    const circumference = 2 * Math.PI * 100; // radius = 100

    // Status messages for different progress stages
    const statusMessages = [
        { at: 0, text: 'INITIALIZING...' },
        { at: 10, text: 'LOADING ASSETS...' },
        { at: 25, text: 'COMPILING NODES...' },
        { at: 40, text: 'BUILDING AI ENGINE...' },
        { at: 55, text: 'GENERATING RUNTIME...' },
        { at: 70, text: 'ENCRYPTING DATA...' },
        { at: 85, text: 'FINALIZING BUILD...' },
        { at: 95, text: 'PREPARING DOWNLOAD...' },
        { at: 100, text: 'COMPLETE!' }
    ];

    // Update progress function
    function updateProgress(value) {
        progress = value;
        percentEl.textContent = Math.floor(progress);

        // Update SVG ring
        const offset = circumference - (progress / 100) * circumference;
        progressRing.style.strokeDashoffset = offset;

        // Update bottom bar
        progressBar.style.width = `${progress}%`;

        // Update status message
        for (let i = statusMessages.length - 1; i >= 0; i--) {
            if (progress >= statusMessages[i].at) {
                statusEl.textContent = statusMessages[i].text;
                break;
            }
        }
    }

    // Animate progress
    let animationFrame;
    const startTime = Date.now();
    const duration = 3500; // 3.5 seconds for full animation

    function animate() {
        const elapsed = Date.now() - startTime;
        const t = Math.min(elapsed / duration, 1);

        // Easing function for more dramatic effect
        const eased = t < 0.5
            ? 4 * t * t * t
            : 1 - Math.pow(-2 * t + 2, 3) / 2;

        updateProgress(eased * 100);

        if (t < 1) {
            animationFrame = requestAnimationFrame(animate);
        } else {
            // Animation complete - trigger download
            setTimeout(() => {
                try {
                    // Generate and download the game
                    const htmlContent = generatePlayableHTML(projectData);
                    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `edu_arg_${projectData.meta.title || 'game'}_${Date.now()}.html`;

                    document.body.appendChild(a);
                    a.click();

                    setTimeout(() => {
                        document.body.removeChild(a);
                        URL.revokeObjectURL(url);
                    }, 100);

                    // Show success and hide overlay
                    statusEl.textContent = 'DOWNLOAD STARTED!';
                    percentEl.style.color = '#22c55e'; // Green

                    // Mark download as complete for progress tracking
                    window.gameDownloaded = true;
                    renderNav();

                    setTimeout(() => {
                        overlay.classList.add('hidden');
                        // Reset for next use
                        percentEl.style.color = '';
                        updateProgress(0);
                        bgBlocks.innerHTML = '';
                    }, 1500);

                } catch (e) {
                    console.error("Download failed:", e);
                    statusEl.textContent = 'ERROR!';
                    percentEl.textContent = '!';
                    percentEl.style.color = '#ef4444';

                    setTimeout(() => {
                        showToast('ダウンロードの生成に失敗しました: ' + e.message, 'error');
                        overlay.classList.add('hidden');
                        percentEl.style.color = '';
                        updateProgress(0);
                        bgBlocks.innerHTML = '';
                    }, 1000);
                }
            }, 500);
        }
    }

    // Start animation
    animationFrame = requestAnimationFrame(animate);
}

// Fallback simple download (original function)
function downloadGameSimple() {
    try {
        const htmlContent = generatePlayableHTML(projectData);
        const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `edu_arg_${Date.now()}.html`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 100);

        // Mark download as complete for progress tracking
        window.gameDownloaded = true;
        renderNav();
    } catch (e) {
        console.error("Download failed:", e);
        showToast('ダウンロードの生成に失敗しました: ' + e.message, 'error');
    }
}

// Create animated background blocks for download overlay
function createBackgroundBlocks(container) {
    if (!container) return;
    container.innerHTML = '';

    const colors = ['#06b6d4', '#0891b2', '#0e7490', '#155e75'];
    const numBlocks = 40;

    for (let i = 0; i < numBlocks; i++) {
        const block = document.createElement('div');
        const size = Math.random() * 60 + 20;
        const x = Math.random() * 100;
        const y = Math.random() * 100;
        const delay = Math.random() * 5;
        const duration = Math.random() * 3 + 2;
        const color = colors[Math.floor(Math.random() * colors.length)];

        block.style.cssText = `
            position: absolute;
            left: ${x}%;
            top: ${y}%;
            width: ${size}px;
            height: ${size}px;
            background: ${color};
            opacity: ${Math.random() * 0.2 + 0.05};
            border-radius: 4px;
            filter: blur(${Math.random() * 20 + 10}px);
            animation: floatBlock ${duration}s ease-in-out ${delay}s infinite alternate;
        `;
        container.appendChild(block);
    }

    // Add animation keyframes if not already added
    if (!document.getElementById('download-block-animation')) {
        const style = document.createElement('style');
        style.id = 'download-block-animation';
        style.textContent = `
            @keyframes floatBlock {
                0% { transform: translate(0, 0) scale(1); }
                100% { transform: translate(${Math.random() * 40 - 20}px, ${Math.random() * 40 - 20}px) scale(${Math.random() * 0.5 + 0.8}); }
            }
        `;
        document.head.appendChild(style);
    }
}

// プレイ可能なHTML文字列を生成するメイン関数
// ==========================================================================
// Export Logic (ゲームのエクスポート処理)
// ==========================================================================

// 現在のプロジェクトデータを基に、単一のHTMLファイルとしてゲームを生成します。
// 生成されたHTMLには、ランタイムエンジン（scriptContent）が埋め込まれます。
function generatePlayableHTML(data) {
    // NOTE: Double escaping backslashes (\\) and template literals (\${}) is crucial here.

    // Clone data to avoid modifying the original and inject globalApiKey
    const dataToExport = JSON.parse(JSON.stringify(data));
    if (globalApiKey) {
        dataToExport.globalApiKey = globalApiKey;
    }

    // ==========================================================================
    // Runtime Engine (エクスポートされたゲーム内で動作するスクリプト)
    // ==========================================================================
    // この文字列内のコードは、エクスポート後のHTMLファイル内で実行されます。
    // 編集画面のロジックとは独立しており、プレイヤーが遊ぶための機能を提供します。
    const scriptContent = `
const PLAYER_NAME_PLACEHOLDER = '\${playerName}';

window.onerror = function(msg, url, line, col, error) {
    alert("System Error: " + msg + "\\nLine: " + line);
    return false;
};

const gameData = ${JSON.stringify(dataToExport).replace(/<\/script>/g, '<\\/script>').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')};
const savedState = (function() {
    try {
        const reset = new URLSearchParams(window.location.search).has('reset');
        const key = 'arg_save_' + (gameData.meta.title || 'default');
        if (reset) { localStorage.removeItem(key); return null; }
        const s = localStorage.getItem(key);
        return s ? JSON.parse(s) : null;
    } catch(e) { return null; }
})();

window.saveState = function() {
    try {
        const s = {
            nodeId: currentNodeId,
            history: chatHistory,
            count: chatCount,
            score: gameScore,
            details: scoreDetails,
            pending: pendingNode ? pendingNode.id : null,
            notif: notificationArrived,
            lastEmail: lastEmailId
        };
        localStorage.setItem('arg_save_' + (gameData.meta.title || 'default'), JSON.stringify(s));
    } catch(e) {}
};

let currentNodeId = savedState ? savedState.nodeId : (function() {
    if (!gameData.nodes || gameData.nodes.length === 0) return null;
    const opening = gameData.nodes.find(n => n.type === 'opening');
    return opening ? opening.id : gameData.nodes[0].id;
})();
let chatHistory = savedState ? savedState.history : [];
let chatCount = savedState ? savedState.count : 0;
let gameScore = savedState ? savedState.score : 0;
let scoreDetails = savedState ? savedState.details : {};
let pendingNode = savedState && savedState.pending ? gameData.nodes.find(n => n.id === savedState.pending) : null;
let notificationArrived = savedState ? savedState.notif : false;
let lastEmailId = savedState ? savedState.lastEmail : null;

// Expose character and missions for AI context
const character = gameData.character || {};
const missions = gameData.missions || [];
// const metaParams = gameData.metaParams || {};

// --- GAME ENGINE ---

// Global App Opener
window.openApp = function(nodeId) {
    if(!nodeId) {
        alert('アプリが開けません');
        return;
    }
    
    // 通知待ち状態で、まだ通知が来ていない場合は反応しない
    if (pendingNode && pendingNode.id === nodeId && !notificationArrived) {
        return; 
    }
    
    pendingNode = null; 
    notificationArrived = false;
    currentNodeId = nodeId; // 直接遷移
    render();
};

// 日時フォーマットヘルパー
function getFormattedTime() {
    const now = new Date();
    return now.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
}
function getFormattedDate() {
    const now = new Date();
    return now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

// メイン描画関数: 現在のノードIDに基づいて画面を描画する
function render() {
    saveState();
    const root = document.getElementById('app-root');
    
    // Virtual Home State (Waiting for app open)
    if(currentNodeId === 'virtual_home') {
        const homeNode = gameData.nodes.find(n => n.type === 'os_home') || {};
        renderVirtualHome(root, homeNode);
        return;
    }
    if(currentNodeId === 'virtual_inbox') {
        renderVirtualInbox(root);
        return;
    }

    const node = gameData.nodes.find(n => n.id === currentNodeId);
    if(!node) return root.innerHTML = '<div class="p-10">Error: Node not found</div>';
    if(node && node.type === 'email') lastEmailId = node.id;

    // チャットノードに入った時の初期化処理
    if(node.type === 'chat' && chatHistory.length === 0) {
         if(node.messages && node.messages[0] && node.messages[0].text) {
             chatHistory.push({sender: 'them', text: node.messages[0].text});
         }
         if(node.initialImage) {
             chatHistory.push({sender: 'them', image: node.initialImage});
         }
         chatCount = 0;
    }

    let html = '';
    // Status Bar with Realtime Clock
    const timeStr = getFormattedTime();
    
    html += '<div class="h-6 bg-white/0 absolute w-full top-0 flex justify-between px-4 pt-1 z-50 text-xs font-bold pointer-events-none ' + (node.type === 'os_home' ? 'text-white' : 'text-slate-800') + '"><span>' + timeStr + '</span><span>100%</span></div>';

    // Main Content Area
    html += '<div class="w-full h-full fade-in relative">';
    
    if(node.type === 'os_home') {
        // Check for auto-transition (notification)
        if(node.next) {
            let nextNode = gameData.nodes.find(n => n.id === node.next);

            // Handle explicit Delay Node (Skip it and look at the next one)
            if(nextNode && nextNode.type === 'delay' && nextNode.next) {
                nextNode = gameData.nodes.find(n => n.id === nextNode.next);
            }

            // If next is a notification type, switch to virtual_home mode to handle delay
            if(nextNode && (nextNode.type === 'chat' || nextNode.type === 'email' || nextNode.type === 'phone')) {
                pendingNode = nextNode;
                currentNodeId = 'virtual_home'; // Switch state
                renderVirtualHome(root, node);
                return;
            }
        }
        html += getHomeHTML(node);
    } 
    else if(node.type === 'opening') {
        const inputHtml = node.requirePlayerName ? \`<div class="mb-4 w-full max-w-xs fade-in" style="animation-delay: 2s;"><input type="text" id="player-name-input" class="w-full bg-transparent border-b border-white/50 text-white text-center py-2 focus:outline-none focus:border-white placeholder-white/30" placeholder="名前を入力してください"></div>\` : '';
        const btnAction = node.requirePlayerName ? \`const name = document.getElementById('player-name-input').value; if(!name) { alert('名前を入力してください'); return; } gameData.playerName = name; triggerNext('\${node.next}')\` : \`triggerNext('\${node.next}')\`;
        
        html += \`
            <div class="h-full w-full bg-black flex flex-col items-center justify-center p-8 text-center fade-in">
                <div class="text-white font-mono text-sm leading-loose mb-8">
                    \${(node.text || '物語が始まります...').split('').map((char, i) => 
                        \`<span style="animation: fadeIn 0.1s forwards; animation-delay: \${i * 0.05}s; opacity: 0;">\${char}</span>\`
                    ).join('')}
                </div>
                \${inputHtml}
                <button onclick="\${btnAction}" class="px-6 py-2 border border-white/30 text-white text-xs tracking-widest hover:bg-white/10 transition opacity-0" style="animation: fadeIn 1s forwards; animation-delay: \${(node.text || '').length * 0.05 + 0.5}s">
                    \${node.buttonText || 'START'}
                </button>
                <style>
                    @keyframes fadeIn { to { opacity: 1; } }
                </style>
            </div>
        \`;
    }
    else if(node.type === 'search') {
        html += \`
            <div class="bg-white h-full flex flex-col pt-12 px-6 relative">
                <button class="absolute top-4 left-4 text-slate-400 hover:text-slate-600 flex items-center gap-1" onclick="currentNodeId='virtual_home'; render();"><i data-lucide="chevron-left"></i> Home</button>
                <div class="text-center mb-8"><span class="text-4xl font-bold text-slate-700"><span class="text-blue-500">G</span>oogle</span></div>
                <input type="text" id="search-input" class="w-full border border-slate-300 rounded-full py-3 px-5 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="検索...">
                <button onclick="handleSearch()" class="mt-4 bg-slate-100 text-slate-600 px-6 py-2 rounded text-sm mx-auto hover:bg-slate-200">Google 検索</button>
                <div class="mt-10 p-4 bg-yellow-50 text-yellow-800 text-xs rounded border border-yellow-100">Hint: \${node.hint}</div>
            </div>
        \`;
    }
    else if(node.type === 'web') {
        html += \`
            <div class="bg-white h-full flex flex-col pt-8">
                <div class="bg-slate-100 border-b p-2 flex items-center gap-2 text-xs text-slate-500 px-4">
                    <button class="hover:text-slate-800" onclick="currentNodeId='virtual_home'; render();"><i data-lucide="chevron-left" class="w-4 h-4"></i></button>
                    <i data-lucide="lock" class="w-3 h-3"></i> <div class="bg-white px-2 py-1 rounded flex-1">\${node.url}</div>
                </div>
                <div class="flex-1 overflow-y-auto relative">
                    \${node.html}
                </div>
            </div>
        \`;
    }
    else if(node.type === 'form') {
        html += \`
            <div class="bg-white h-full flex flex-col pt-8 overflow-y-auto">
                <div class="bg-slate-800 text-white p-4 flex justify-between items-center">
                    <h2 class="font-bold">\${node.title || '応募フォーム'}</h2>
                    <button class="text-sm text-slate-300 hover:text-white" onclick="currentNodeId='virtual_home'; render();">✕ 閉じる</button>
                </div>
                <div class="p-6 space-y-4">
                    <p class="text-sm text-slate-600 mb-4">\${node.description || '以下のフォームに入力してください'}</p>
                    <div><label class="text-xs font-bold text-slate-500">氏名</label><input type="text" id="form-name-input" class="w-full border p-2 rounded" placeholder="氏名を入力"></div>
                    <div><label class="text-xs font-bold text-slate-500">志望動機</label><textarea class="w-full border p-2 rounded h-24" placeholder="志望動機を入力"></textarea></div>
                    <button onclick="handleFormSubmit('\${node.next}')" class="w-full bg-orange-500 text-white font-bold py-3 rounded-lg shadow mt-4 hover:bg-orange-600">\${node.submitText || '送信する'}</button>
                </div>
            </div>
        \`;
    }
    else if(node.type === 'delay') {
         html += \`<div class="h-full bg-black flex items-center justify-center"><div class="w-8 h-8 border-4 border-white border-t-transparent rounded-full animate-spin"></div></div>\`;
         setTimeout(() => triggerNext(node.next), node.duration || 2000);
    }
    else if(node.type === 'phone') {
        html += \`
            <div class="h-full w-full mesh-bg flex flex-col items-center pt-24 text-white relative overflow-hidden">
                <!-- Top Status Bar -->
                <div class="absolute top-0 w-full flex justify-between px-4 py-2 text-xs font-bold text-slate-500 z-20">
                    <span>\${getFormattedTime()}</span>
                    <div class="flex gap-1">
                        <i data-lucide="wifi" class="w-3 h-3"></i>
                        <i data-lucide="battery" class="w-3 h-3"></i>
                    </div>
                </div>


                <!-- Caller Info -->
                <button class="absolute top-10 left-4 z-30 text-white/80 hover:text-white transition" onclick="currentNodeId='virtual_home'; render();">
                    <i data-lucide="chevron-left" class="w-8 h-8 drop-shadow-md"></i>
                </button>
                <div class="flex flex-col items-center mt-12 mb-8 z-10">
                    <div class="w-32 h-32 rounded-full bg-gradient-to-br from-slate-200 to-slate-300 flex items-center justify-center mb-6 shadow-2xl ring-4 ring-white/20 overflow-hidden">
                        \${node.callerIcon ? \`<img src="\${node.callerIcon}" class="w-full h-full object-cover">\` : \`<i data-lucide="user" class="w-16 h-16 text-slate-500"></i>\`}
                    </div>
                    <h2 class="text-3xl font-bold mb-2 shadow-black/10 drop-shadow-md">\${node.caller}</h2>
                    <div id="call-timer" class="text-sm opacity-80 font-mono font-medium">00:00</div>
                </div>
                
                <!-- Answer Button (Initial State) -->
                <div id="incoming-ui" class="absolute bottom-24 w-full flex justify-center z-20">
                    <div class="flex flex-col items-center gap-3 cursor-pointer group" onclick="startCall()">
                        <div class="w-20 h-20 rounded-full bg-green-500/90 backdrop-blur-md flex items-center justify-center animate-bounce shadow-lg shadow-green-500/40 border-4 border-white/20 transition hover:scale-105">
                            <i data-lucide="phone" class="w-8 h-8 text-white fill-current"></i>
                        </div>
                        <span class="text-sm font-bold tracking-wider shadow-black/20 drop-shadow-sm">応答</span>
                    </div>
                </div>

                <!-- Active Call UI (Hidden initially) -->
                <div id="call-active-ui" class="hidden absolute inset-0 flex flex-col items-center justify-between pb-12 pt-40 z-30 mesh-bg">
                    <div class="flex flex-col items-center">
                        <div class="w-32 h-32 rounded-full bg-slate-200 flex items-center justify-center mb-6 shadow-xl overflow-hidden ring-4 ring-white/20">
                             \${node.callerIcon ? \`<img src="\${node.callerIcon}" class="w-full h-full object-cover">\` : \`<i data-lucide="user" class="w-16 h-16 text-slate-500"></i>\`}
                        </div>
                        <h2 class="text-2xl font-bold mb-2 text-slate-800">\${node.caller}</h2>
                        <div id="active-timer" class="text-sm text-slate-500 font-mono font-medium">00:00</div>
                    </div>

                    <!-- Control Icons -->
                    <div class="w-full px-8">
                        <div class="glass-panel rounded-3xl p-6 mb-8 mx-4 flex justify-around items-center">
                            <div class="flex flex-col items-center gap-2 opacity-80 hover:opacity-100 transition cursor-pointer">
                                <div class="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center"><i data-lucide="mic-off" class="text-slate-600"></i></div>
                                <span class="text-[10px] text-slate-600 font-bold">消音</span>
                            </div>
                            <div class="flex flex-col items-center gap-2 opacity-80 hover:opacity-100 transition cursor-pointer">
                                <div class="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center"><i data-lucide="video" class="text-slate-600"></i></div>
                                <span class="text-[10px] text-slate-600 font-bold">ビデオ</span>
                            </div>
                            <div class="flex flex-col items-center gap-2 opacity-80 hover:opacity-100 transition cursor-pointer">
                                <div class="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center"><i data-lucide="volume-2" class="text-slate-600"></i></div>
                                <span class="text-[10px] text-slate-600 font-bold">スピーカー</span>
                            </div>
                        </div>

                        <!-- Hang Up Button -->
                        <div class="flex justify-center">
                            <div class="w-20 h-20 rounded-full bg-red-500 flex items-center justify-center shadow-xl shadow-red-500/30 hover:bg-red-600 transition cursor-pointer" onclick="endCall('\${node.next}')">
                                <i data-lucide="phone-off" class="w-10 h-10 text-white fill-current"></i>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        \`;
    }
    else if(node.type === 'email') {
        html += \`
            <div class="bg-white h-screen flex flex-col pt-8">
                <div class="bg-slate-50 border-b p-4 flex justify-between items-center">
                    <span class="text-blue-600 font-bold" onclick="currentNodeId='virtual_inbox'; render();">＜ 受信箱</span>
                </div>
                <div class="p-5 flex-1 overflow-y-auto">
                    <h1 class="font-bold text-lg mb-4">\${node.subject}</h1>
                    <div class="flex items-center gap-3 mb-6">
                        <div class="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-bold">\${node.sender[0]}</div>
                        <div><div class="text-sm font-bold">\${node.sender}</div><div class="text-xs text-slate-400">To: 自分</div></div>
                    </div>
                    <div class="text-slate-800 leading-relaxed whitespace-pre-wrap text-sm">\${node.body}</div>

                    \${node.linkText ? \`<button onclick="triggerNext('\${node.next}')" class="mt-8 w-full bg-blue-600 text-white py-3 rounded-lg font-bold shadow hover:bg-blue-700">\${node.linkText}</button>\` : ''}
                </div>
            </div>
        \`;
    }
    if (node.type === 'video') {
        html += \`
            <div class="bg-slate-900 h-full relative">
                 <img src="\${node.image}" class="w-full h-full object-cover opacity-80">
                 <div class="absolute bottom-0 w-full h-40 bg-gradient-to-t from-black/90 to-transparent p-6">
                    <div class="text-white font-bold text-lg mb-1">\${node.streamName}</div>
                     <div class="text-white/80 text-sm italic mb-4">"\${node.script}"</div>
                     <div class="flex gap-4 justify-center">
                        <button class="w-12 h-12 rounded-full bg-slate-700 flex items-center justify-center text-white"><i data-lucide="mic-off"></i></button>
                        <button class="w-12 h-12 rounded-full bg-red-600 flex items-center justify-center text-white" onclick="triggerNext('\${node.next}')"><i data-lucide="phone-off"></i></button>
                     </div>
                 </div>
            </div>
        \`;
    } else if (node.type === 'chat') {
        // Enhanced Chat Export
        const apiKeyField = node.chatMode === 'ai' && !node.apiKey && !gameData.globalApiKey ? '<div class="px-4 py-2 bg-yellow-50 text-xs text-yellow-700 mb-2">API Key Required</div><input type="password" id="user-api-key" placeholder="Gemini API Key" class="w-full border p-2 mb-2 rounded text-xs">' : '';
        const forceEndBtn = node.chatMode === 'ai' ? '<button onclick="evaluateChat(gameData.nodes.find(n => n.id === currentNodeId))" class="text-xs bg-red-100 text-red-600 px-2 py-1 rounded ml-auto">会話終了</button>' : '';

        // Use node.initialMessages or empty array for static export
        // Use dynamic chatHistory for stateful rendering
        const exportChatHistory = chatHistory;
        const bubblesHtml = exportChatHistory.map(m => {
            const iconHtml = m.sender === 'them'
                ? (node.icon ? \`<img src="\${node.icon}" class="w-8 h-8 rounded-full border border-slate-200 object-cover flex-shrink-0 self-end mb-1">\` 
                             : \`<div class="w-8 h-8 rounded-full bg-gradient-to-br from-purple-400 to-pink-500 shadow-sm flex-shrink-0 self-end mb-1"></div>\`)
                : '';

            if (m.image) {
                return \`
                    <div class="flex gap-2 \${m.sender === 'me' ? 'flex-row-reverse' : ''} mb-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
                        \${iconHtml}
                        <div class="p-1 rounded-2xl shadow-sm \${m.sender === 'me' ? 'bg-[#007AFF] rounded-tr-sm' : 'bg-white rounded-tl-sm border border-slate-100'} max-w-[75%]">
                            <img src="\${m.image}" class="rounded-lg max-w-full h-auto">
                        </div>
                    </div>
                \`;
            } else if (m.text) {
                const lines = m.text.split('\\n');
                return lines.map(line => {
                    const processedLine = line.split(PLAYER_NAME_PLACEHOLDER).join(window.currentPlayerName || 'あなた');
                    if (!processedLine.trim()) return '';
                    return \`
                        <div class="flex gap-2 \${m.sender === 'me' ? 'flex-row-reverse' : ''} mb-1 animate-in fade-in slide-in-from-bottom-1 duration-200">
                             \${iconHtml}
                            <div class="px-3.5 py-2 rounded-2xl shadow-sm text-sm max-w-[75%] leading-relaxed \${m.sender === 'me' ? 'bg-[#007AFF] text-white rounded-br-sm' : 'bg-white text-slate-800 rounded-bl-sm border border-slate-100'}">
                                \${processedLine}
                            </div>
                        </div>
                    \`;
                }).join('');
            }
            return '';
        }).join('');

        html += \`
            <div class="h-full bg-slate-50 flex flex-col pt-10 relative overflow-hidden">
                 <!-- Background Blur -->
                 <div class="absolute inset-0 bg-blue-500/5 pointer-events-none"></div>

                 <!-- Chat Header -->
                 <div class="absolute top-0 w-full z-20 bg-white/70 backdrop-blur-xl border-b border-white/20 pt-10 pb-3 px-4 shadow-sm flex items-center gap-3">
                    <button class="text-blue-500 flex items-center gap-1 text-sm font-medium hover:opacity-70 transition" onclick="currentNodeId='virtual_home'; render();">
                        <i data-lucide="chevron-left" class="w-6 h-6"></i>
                    </button>
                    <div class="w-9 h-9 rounded-full bg-gradient-to-br from-purple-400 to-pink-500 flex items-center justify-center text-white text-xs font-bold shadow-inner">
                        \${node.partner ? node.partner.charAt(0) : 'U'}
                    </div>
                    <div class="flex-1 flex flex-col justify-center">
                        <span class="font-bold text-sm text-slate-800 leading-tight">\${node.partner}</span>
                        <span class="text-[10px] text-slate-500 leading-tight">Active now</span>
                    </div>
                    \${forceEndBtn}
                 </div>

                 <!-- Chat Body -->
                 <div id="chat-messages" class="flex-1 p-4 pt-20 overflow-y-auto space-y-4 pb-24 scrollbar-hide">
                    \${apiKeyField}
                    <div class="text-center py-4 text-xs text-slate-400 font-medium">Today \${getFormattedTime()}</div>
                    \${bubblesHtml}
                 </div>

                 <!-- Input Area -->
                 <div class="absolute bottom-0 w-full p-3 bg-white/80 backdrop-blur-xl border-t border-white/20 flex items-end gap-2 z-20 pb-6">
                    <button class="p-2 text-slate-400 hover:text-blue-500 transition"><i data-lucide="plus" class="w-6 h-6"></i></button>
                    <div class="flex-1 bg-slate-100 border border-slate-200 rounded-2xl flex items-center px-3 py-1 focus-within:ring-2 focus-within:ring-blue-500/50 transition">
                        <input type="text" id="chat-input" class="w-full bg-transparent border-none text-sm text-slate-900 placeholder-slate-400 focus:ring-0 py-2 h-auto max-h-24 resize-none" placeholder="メッセージ" onkeypress="if(event.key === 'Enter') handleChatSend()">
                        <button class="ml-1 p-1 text-slate-400 hover:text-blue-500"><i data-lucide="mic" class="w-4 h-4"></i></button>
                    </div>
                    <button onclick="handleChatSend()" class="w-10 h-10 rounded-full bg-[#007AFF] flex items-center justify-center text-white hover:bg-blue-600 transition shadow-lg hover:shadow-blue-500/30 active:scale-95">
                        <i data-lucide="arrow-up" class="w-5 h-5 font-bold"></i>
                    </button>
                </div>
                
                 <!-- Chat Loading Overlay -->
                 <div id="chat-loading" class="hidden absolute inset-0 bg-black/20 z-50 flex items-center justify-center">
                    <div class="bg-white/90 backdrop-blur p-4 rounded-2xl shadow-lg text-xs font-bold flex items-center gap-2 border border-white/50">
                        <div class="w-4 h-4 border-2 border-blue-500 rounded-full animate-spin border-t-transparent"></div>
                        <span class="text-slate-700">採点中...</span>
                    </div>
                 </div>
            </div>
        \`;
} else if (node.type === 'ending') {
    // Glitch Ending
    html += \`
        <div class="glitch-container">
                <div class="glitch-layer"></div>
                <div class="scanline"></div>
                <div class="absolute inset-0 flex items-center justify-center">
                    <h1 class="glitch-text text-4xl tracking-widest">GAME CLEAR</h1>
                </div>
                <div class="credits-scroll">
                    <div class="text-lg font-bold mb-8">STAFF ROLL</div>
                    <div class="whitespace-pre-wrap leading-loose text-sm opacity-80">\${node.credits || 'Thank you for playing.'}</div>
                </div>
            </div >
    \`;
        
        // Auto-advance after credits (approx 12s) to Evaluation
        setTimeout(() => {
             // Find the last chat node to evaluate
             // In this simple flow, it's likely the node before this one, or we search for a chat node
             const chatNodes = gameData.nodes.filter(n => n.type === 'chat' && n.chatMode === 'ai');
             const lastChatNode = chatNodes[chatNodes.length - 1];
             
             if (lastChatNode) {
                 // Trigger evaluation using the last chat node's config, but transition to THIS node's next (Result)
                 evaluateChat(lastChatNode, node.next);
             } else {
                 triggerNext(node.next);
             }
        }, 12000);
    }
    else if(node.type === 'result') {
         // Stories-Style Result Screen (String Concatenation Only)
         var maxScore = gameData.ice && gameData.ice.rubricMatrix ? gameData.ice.rubricMatrix.reduce(function(sum, r) { return sum + (r.i_score || 0) + (r.c_score || 0) + (r.e_score || 0); }, 0) : 100;
         var percentage = Math.round((gameScore / maxScore) * 100);
         var isPass = percentage >= 70;
         
         var feedbackGood = scoreDetails && scoreDetails.feedback && scoreDetails.feedback.good ? scoreDetails.feedback.good : '特になし';
         var feedbackBad = scoreDetails && scoreDetails.feedback && scoreDetails.feedback.improvement ? scoreDetails.feedback.improvement : '特になし';
         
         var careerTitle = isPass ? '昇格辞令' : '辞職勧告';
         var careerMsg = isPass ? '素晴らしい成果です。あなたのランクをアップグレードします。' : '残念ながら、今回の成果は期待を下回りました。';
         var careerIcon = isPass ? 'award' : 'alert-triangle';
         var careerColor = isPass ? 'from-emerald-400 to-green-600' : 'from-rose-500 to-red-700';
         var careerSub = isPass ? 'PROMOTION' : 'WARNING';
         
         var scoreLabel = percentage >= 80 ? 'Perfect!' : (percentage >= 60 ? 'Good Job!' : 'Keep Going');
         var dashOffset = 753 - (753 * percentage / 100);
         
         // Extract ICE scores and reasons from scoreDetails
         // scoreDetails.details structure: { "CategoryName1": { I: score, C: score, E: score }, ... }
         // We need to sum all I scores, all C scores, all E scores across categories
         var rubricMatrix = gameData.ice && gameData.ice.rubricMatrix ? gameData.ice.rubricMatrix : [];
         var detailsObj = scoreDetails && scoreDetails.details ? scoreDetails.details : {};
         
         var iScoreTotal = 0;
         var cScoreTotal = 0;
         var eScoreTotal = 0;
         var iMaxTotal = 0;
         var cMaxTotal = 0;
         var eMaxTotal = 0;
         
         rubricMatrix.forEach(function(row) {
             var cat = row.category;
             var catData = detailsObj[cat] || {};
             iScoreTotal += (catData.I || 0);
             cScoreTotal += (catData.C || 0);
             eScoreTotal += (catData.E || 0);
             iMaxTotal += (parseInt(row.i_score) || 0);
             cMaxTotal += (parseInt(row.c_score) || 0);
             eMaxTotal += (parseInt(row.e_score) || 0);
         });
         
         var iScore = iScoreTotal + ' / ' + iMaxTotal;
         var cScore = cScoreTotal + ' / ' + cMaxTotal;
         var eScore = eScoreTotal + ' / ' + eMaxTotal;
         
         // Get overall reason/feedback from scoreDetails
         var overallReason = scoreDetails && scoreDetails.reason ? scoreDetails.reason : '';
         var iReason = overallReason || (scoreDetails && scoreDetails.feedback && scoreDetails.feedback.good ? scoreDetails.feedback.good : '評価なし');
         var cReason = overallReason || '評価なし';
         var eReason = scoreDetails && scoreDetails.feedback && scoreDetails.feedback.improvement ? scoreDetails.feedback.improvement : '評価なし';
         
         // Get rubric texts from gameData.ice.rubricMatrix
         var iTexts = rubricMatrix.map(function(r) { return r.i_text || ''; }).filter(function(t) { return t; }).join(' / ');
         var cTexts = rubricMatrix.map(function(r) { return r.c_text || ''; }).filter(function(t) { return t; }).join(' / ');
         var eTexts = rubricMatrix.map(function(r) { return r.e_text || ''; }).filter(function(t) { return t; }).join(' / ');
         iTexts = iTexts || '用語や事実を正確に理解し、説明することができていましたか？';
         cTexts = cTexts || '知識同士の関係や、自分の経験とのつながりを見つけられましたか？';
         eTexts = eTexts || '学んだことを新しい状況に応用し、独自の提案ができましたか？';
         
         // Build slide contents as array of objects
         var slides = [];
         
         // Slide 1: Intro
         slides.push({
             color: 'from-orange-400 to-amber-600',
             html: '<div class="flex flex-col items-center justify-center h-full text-center p-8">' +
                   '<div class="text-xs font-bold tracking-widest border border-white/30 rounded-full px-3 py-1 mb-8 uppercase">Year in Review</div>' +
                   '<h2 class="text-4xl font-bold leading-relaxed mb-4">あなたの結果を<br>振り返ってみましょう。</h2>' +
                   '<i data-lucide="play-circle" class="w-16 h-16 opacity-80 mt-8 animate-pulse"></i>' +
                   '</div>'
         });
         
         // Slide 2: Career Result
         slides.push({
             color: careerColor,
             html: '<div class="flex flex-col items-center justify-center h-full text-center p-8">' +
                   '<div class="bg-white/20 p-6 rounded-full mb-8 backdrop-blur-sm"><i data-lucide="' + careerIcon + '" class="w-16 h-16 text-white"></i></div>' +
                   '<div class="bg-black/20 text-white text-xs font-bold px-4 py-1 rounded-full mb-4">' + careerSub + '</div>' +
                   '<h2 class="text-5xl font-black mb-6 tracking-tighter">' + careerTitle + '</h2>' +
                   '<p class="text-lg font-medium opacity-90 leading-relaxed">' + careerMsg + '</p>' +
                   '</div>'
         });
         
         // Slide 3: Score
         slides.push({
             color: 'from-violet-500 to-purple-700',
             html: '<div class="flex flex-col items-center justify-center h-full text-center p-8">' +
                   '<h3 class="text-lg font-bold opacity-80 mb-8">あなたの学びの点数</h3>' +
                   '<div class="relative mb-8">' +
                   '<svg class="w-64 h-64 transform -rotate-90"><circle cx="128" cy="128" r="120" stroke="rgba(255,255,255,0.2)" stroke-width="12" fill="none"/><circle cx="128" cy="128" r="120" stroke="white" stroke-width="12" fill="none" stroke-dasharray="753" stroke-dashoffset="' + dashOffset + '" style="transition: stroke-dashoffset 1.5s ease-out;"/></svg>' +
                   '<div class="absolute inset-0 flex flex-col items-center justify-center"><span class="text-7xl font-black">' + gameScore + '</span><span class="text-xl opacity-70">/ ' + maxScore + '</span></div>' +
                   '</div>' +
                   '<div class="text-2xl font-bold">' + scoreLabel + '</div>' +
                   '</div>'
         });
         
         // Slide 4: ICE - Ideas
         slides.push({
             color: 'from-orange-400 to-red-500',
             html: '<div class="h-full p-6 pt-16 overflow-y-auto">' +
                   '<h3 class="text-5xl font-black mb-2 opacity-50">I</h3>' +
                   '<h2 class="text-2xl font-bold mb-4">基礎・知識</h2>' +
                   '<div class="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/20 shadow-xl">' +
                   '<div class="text-sm leading-relaxed mb-3 opacity-80">' + iTexts + '</div>' +
                   '<div class="border-t border-white/20 pt-3 mt-3">' +
                   '<div class="text-xs opacity-70 mb-1">Score</div>' +
                   '<div class="text-3xl font-black mb-3">' + iScore + ' <span class="text-sm opacity-50">pt</span></div>' +
                   '<div class="text-xs opacity-70 mb-1">Reason</div>' +
                   '<div class="text-sm bg-white/10 p-3 rounded-lg">' + iReason + '</div>' +
                   '</div></div></div>'
         });
         
         // Slide 5: ICE - Connections
         slides.push({
             color: 'from-cyan-400 to-blue-600',
             html: '<div class="h-full p-6 pt-16 overflow-y-auto">' +
                   '<h3 class="text-5xl font-black mb-2 opacity-50">C</h3>' +
                   '<h2 class="text-2xl font-bold mb-4">関連・つながり</h2>' +
                   '<div class="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/20 shadow-xl">' +
                   '<div class="text-sm leading-relaxed mb-3 opacity-80">' + cTexts + '</div>' +
                   '<div class="border-t border-white/20 pt-3 mt-3">' +
                   '<div class="text-xs opacity-70 mb-1">Score</div>' +
                   '<div class="text-3xl font-black mb-3">' + cScore + ' <span class="text-sm opacity-50">pt</span></div>' +
                   '<div class="text-xs opacity-70 mb-1">Reason</div>' +
                   '<div class="text-sm bg-white/10 p-3 rounded-lg">' + cReason + '</div>' +
                   '</div></div></div>'
         });
         
         // Slide 6: ICE - Extensions
         slides.push({
             color: 'from-purple-500 to-indigo-700',
             html: '<div class="h-full p-6 pt-16 overflow-y-auto">' +
                   '<h3 class="text-5xl font-black mb-2 opacity-50">E</h3>' +
                   '<h2 class="text-2xl font-bold mb-4">応用・実践</h2>' +
                   '<div class="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/20 shadow-xl">' +
                   '<div class="text-sm leading-relaxed mb-3 opacity-80">' + eTexts + '</div>' +
                   '<div class="border-t border-white/20 pt-3 mt-3">' +
                   '<div class="text-xs opacity-70 mb-1">Score</div>' +
                   '<div class="text-3xl font-black mb-3">' + eScore + ' <span class="text-sm opacity-50">pt</span></div>' +
                   '<div class="text-xs opacity-70 mb-1">Reason</div>' +
                   '<div class="text-sm bg-white/10 p-3 rounded-lg">' + eReason + '</div>' +
                   '</div></div></div>'
         });
         
         // Slide 7: Feedback (no buttons - moved to final slide)
         slides.push({
             color: 'from-slate-800 to-slate-900',
             html: '<div class="flex flex-col h-full p-6 pt-12 text-center justify-start overflow-y-auto">' +
                   '<div class="mb-4"><div class="text-green-400 font-bold mb-2 text-sm">GOOD POINTS</div><div class="text-sm bg-green-900/30 p-3 rounded-lg border border-green-500/30 text-green-100">' + feedbackGood + '</div></div>' +
                   '<div class="mb-6"><div class="text-orange-400 font-bold mb-2 text-sm">ADVICE</div><div class="text-sm bg-orange-900/30 p-3 rounded-lg border border-orange-500/30 text-orange-100">' + feedbackBad + '</div></div>' +
                   '<p class="text-xs opacity-50">タップして次へ</p>' +
                   '</div>'
         });
         
         // Slide 8: Final - Buttons (Replay and Download)
         slides.push({
             color: 'from-indigo-600 to-purple-800',
             html: '<div class="flex flex-col h-full p-6 text-center justify-center items-center">' +
                   '<div class="text-4xl font-black mb-2">🎉</div>' +
                   '<h2 class="text-2xl font-bold mb-2">お疲れ様でした！</h2>' +
                   '<p class="text-sm opacity-70 mb-8">あなたの学びの旅が終わりました</p>' +
                   '<button onclick="downloadEvaluation()" class="bg-gradient-to-r from-cyan-400 to-blue-500 text-white font-bold py-3 px-6 rounded-full hover:opacity-90 transition text-sm mb-4 flex items-center gap-2"><i data-lucide="download" class="w-4 h-4"></i>学びの評価をダウンロード</button>' +
                   '<button onclick="restartGame()" class="bg-white text-black font-bold py-3 px-6 rounded-full hover:bg-slate-200 transition text-sm flex items-center gap-2"><i data-lucide="refresh-cw" class="w-4 h-4"></i>もう一度プレイする</button>' +
                   '</div>'
         });
         
         // Define restart function (clears localStorage and reloads)
         window.restartGame = function() {
             try {
                 var key = 'arg_save_' + (gameData.meta.title || 'default');
                 localStorage.removeItem(key);
                 console.log('Game save cleared:', key);
             } catch(e) {
                 console.error('Failed to clear localStorage:', e);
             }
             location.reload();
         };
         
         // Define download function (creates summary element dynamically)
         window.downloadEvaluation = function() {
             console.log('downloadEvaluation called');
             if (!window.html2canvas) {
                 alert('html2canvasが読み込まれていません。ページを更新してください。');
                 return;
             }
             
             // Create summary element dynamically (use solid background to avoid html2canvas gradient issues)
             var summaryEl = document.createElement('div');
             summaryEl.style.cssText = 'position: fixed; left: 0; top: 0; z-index: 9999; background: #4f46e5; color: white; padding: 24px; width: 400px; font-family: sans-serif;';
             summaryEl.innerHTML = '<div style="text-align: center; margin-bottom: 16px; font-size: 24px; font-weight: bold;">学びの評価</div>' +
                 '<div style="text-align: center; margin-bottom: 16px;"><div style="font-size: 48px; font-weight: 900;">' + gameScore + '</div><div style="font-size: 14px; opacity: 0.7;">/ ' + maxScore + ' (' + percentage + '%)</div></div>' +
                 '<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; text-align: center; margin-bottom: 16px;"><div style="background: rgba(255,255,255,0.15); border-radius: 8px; padding: 8px;"><div style="font-size: 10px; opacity: 0.7;">I</div><div style="font-weight: bold;">' + iScore + '</div></div><div style="background: rgba(255,255,255,0.15); border-radius: 8px; padding: 8px;"><div style="font-size: 10px; opacity: 0.7;">C</div><div style="font-weight: bold;">' + cScore + '</div></div><div style="background: rgba(255,255,255,0.15); border-radius: 8px; padding: 8px;"><div style="font-size: 10px; opacity: 0.7;">E</div><div style="font-weight: bold;">' + eScore + '</div></div></div>' +
                 '<div style="text-align: left; font-size: 12px;"><div style="color: #86efac; font-weight: bold; margin-bottom: 4px;">Good:</div><div style="margin-bottom: 8px; opacity: 0.9;">' + feedbackGood.substring(0, 300) + (feedbackGood.length > 300 ? '...' : '') + '</div><div style="color: #fdba74; font-weight: bold; margin-bottom: 4px;">Advice:</div><div style="opacity: 0.9;">' + feedbackBad.substring(0, 300) + (feedbackBad.length > 300 ? '...' : '') + '</div></div>';
             
             document.body.appendChild(summaryEl);
             
             html2canvas(summaryEl, { scale: 2, backgroundColor: '#4f46e5', useCORS: true }).then(function(canvas) {
                 document.body.removeChild(summaryEl);
                 
                 var link = document.createElement('a');
                 link.download = 'learning_evaluation.png';
                 link.href = canvas.toDataURL('image/png');
                 link.click();
                 console.log('Download triggered');
             }).catch(function(err) {
                 console.error('html2canvas error:', err);
                 document.body.removeChild(summaryEl);
                 alert('画像の生成に失敗しました: ' + err.message);
             });
         };
         
         // Build progress bars HTML (with animation)
         var barsHtml = '';
         for (var i = 0; i < slides.length; i++) {
             barsHtml += '<div class="h-1 flex-1 bg-white/30 rounded-full overflow-hidden"><div id="bar-' + i + '" class="h-full bg-white transition-all duration-[10000ms] ease-linear" style="width: 0%;"></div></div>';
         }
         
         // Build Stories Container
         html += '<div id="stories-container" class="absolute inset-0 z-[100] text-white overflow-hidden font-sans select-none bg-gradient-to-br ' + slides[0].color + '">';
         html += '<div class="absolute top-4 left-0 w-full flex gap-1 px-2 z-20">' + barsHtml + '</div>';
         html += '<div id="stories-nav-overlay" class="absolute inset-0 z-10 flex"><div class="w-1/3 h-full" onclick="prevSlide()"></div><div class="w-2/3 h-full" onclick="nextSlide()"></div></div>';
         html += '<div id="slide-content" class="relative z-0 w-full h-full">' + slides[0].html + '</div>';
         html += '<style>@keyframes fade-in-up{0%{opacity:0;transform:translateY(20px);}100%{opacity:1;transform:translateY(0);}}.animate-fade-in-up{animation:fade-in-up 0.8s cubic-bezier(0.16,1,0.3,1) forwards;}@keyframes scale-in{0%{opacity:0;transform:scale(0.9);}100%{opacity:1;transform:scale(1);}}.animate-scale-in{animation:scale-in 0.5s cubic-bezier(0.16,1,0.3,1) forwards;}</style>';
         html += '</div>';
         
         // Store slide data for navigation (will be used by setTimeout)
         window._storiesSlideData = slides;
         window._storiesCurrentSlide = 0;
         
         // Define navigation functions
         window.nextSlide = function() {
             var slides = window._storiesSlideData;
             var current = window._storiesCurrentSlide;
             if (current < slides.length - 1) {
                 window._storiesCurrentSlide = current + 1;
                 updateStoriesSlide();
             }
         };
         
         window.prevSlide = function() {
             var current = window._storiesCurrentSlide;
             if (current > 0) {
                 window._storiesCurrentSlide = current - 1;
                 updateStoriesSlide();
             }
         };
         
         window.updateStoriesSlide = function() {
             var slides = window._storiesSlideData;
             var current = window._storiesCurrentSlide;
             var container = document.getElementById('stories-container');
             var content = document.getElementById('slide-content');
             
             if (container && content && slides[current]) {
                 container.className = 'absolute inset-0 z-[100] text-white overflow-hidden font-sans select-none bg-gradient-to-br ' + slides[current].color;
                 content.innerHTML = slides[current].html;
                 if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
                 
                 // Update bars: completed bars = 100%, current bar animates from 0 to 100%
                 for (var i = 0; i < slides.length; i++) {
                     var bar = document.getElementById('bar-' + i);
                     if (bar) {
                         if (i < current) {
                             bar.style.transition = 'none';
                             bar.style.width = '100%';
                         } else if (i === current) {
                             bar.style.transition = 'none';
                             bar.style.width = '0%';
                             // Trigger reflow then animate
                             bar.offsetWidth;
                             bar.style.transition = 'width 10s linear';
                             bar.style.width = '100%';
                         } else {
                             bar.style.transition = 'none';
                             bar.style.width = '0%';
                         }
                     }
                 }
                 
                 // Reset and start auto-advance timer (except on last slide)
                 if (window._storiesTimer) clearTimeout(window._storiesTimer);
                 if (current < slides.length - 1) {
                     window._storiesTimer = setTimeout(function() {
                         window.nextSlide();
                     }, 10000); // 10 seconds per slide
                 }
                 
                 // Hide navigation overlay on last slide to allow button clicks
                 var navOverlay = document.getElementById('stories-nav-overlay');
                 if (navOverlay) {
                     if (current === slides.length - 1) {
                         navOverlay.style.display = 'none';
                     } else {
                         navOverlay.style.display = 'flex';
                     }
                 }
             }
         };
         
         // Start initial animation for first bar and timer
         setTimeout(function() {
             var bar0 = document.getElementById('bar-0');
             if (bar0) {
                 bar0.style.transition = 'width 10s linear';
                 bar0.style.width = '100%';
             }
         }, 50);
         window._storiesTimer = setTimeout(function() {
             window.nextSlide();
         }, 10000);
    }

    html += '</div>';
    root.innerHTML = html;
    if(window.lucide && window.lucide.createIcons) {
        window.lucide.createIcons();
    }
    
    if(node.type === 'chat') {
        const chatContainer = document.getElementById('chat-messages');
        if(chatContainer) chatContainer.scrollTop = chatContainer.scrollHeight;
    }
}

// --- 仮想ホーム画面の描画ヘルパー ---
function getHomeHTML(node) {
    // Notification Logic
    var notifHTML = '';
    
    // Build Notification if needed
    if (pendingNode) {
        var notifTitle = 'New Notification';
        var notifBody = 'You have a new message';
        var iconType = 'mail';

        if(pendingNode.type === 'email') {
            notifTitle = pendingNode.sender;
            notifBody = pendingNode.subject;
            iconType = 'mail';
        } else if(pendingNode.type === 'chat') {
            notifTitle = pendingNode.partner;
            // Use initial message or first message for notification body
            notifBody = (pendingNode.messages && pendingNode.messages[0] && pendingNode.messages[0].text) 
                        ? pendingNode.messages[0].text.substring(0, 30) + '...'
                        : '新着メッセージがあります';
            iconType = 'message-circle';
        } else if (pendingNode.type === 'search') {
            notifTitle = 'Search';
            notifBody = 'Tap to open search';
            iconType = 'search';
        }
        
        // Use simple string concatenation to avoid template literal nesting issues
        // Remove onclick from here, as it shouldn't be clickable until shown
        var bannerAction = "openApp('" + pendingNode.id + "')";
        if(pendingNode.type === 'email') bannerAction = "currentNodeId='virtual_inbox'; render()";

        notifHTML = '<div id="home-notif" class="notification" onclick="' + bannerAction + '">' +
                    '<div class="w-10 h-10 bg-indigo-500 rounded-lg flex items-center justify-center text-white"><i data-lucide="' + iconType + '"></i></div>' +
                    '<div>' +
                    '<div class="font-bold text-xs text-slate-900">' + notifTitle + '</div>' +
                    '<div class="text-xs text-slate-500 truncate w-48">' + notifBody + '</div>' +
                    '</div>' +
                    '</div>';
    }

    // Build App Grid HTML safely without nested template literals
    var appsHtml = ['phone', 'message-circle', 'search', 'mail', 'camera', 'photos', 'maps', 'settings'].map(function(icon) {
        var clickAction = "";
        // Allow re-opening last email
        if (icon === 'mail') {
             clickAction = "currentNodeId='virtual_inbox'; render()";
        }
        var iconId = 'app-icon-' + icon;
        
        // Logic for App Click
        if(pendingNode) {
            if((icon === 'mail' && pendingNode.type === 'email') ||
               (icon === 'message-circle' && pendingNode.type === 'chat') ||
               (icon === 'search' && pendingNode.type === 'search') ||
               (icon === 'phone' && pendingNode.type === 'phone')) {
                clickAction = (icon === 'mail') ? "currentNodeId='virtual_inbox'; render()" : "openApp('" + pendingNode.id + "')";
            }
        } 
        else if (node && node.apps && node.apps.includes(icon)) {
            if(icon === 'search' && node.next) {
                clickAction = "triggerNext('" + node.next + "')";
            }
        }

        // Icons handled by CSS/Lucide, uniform look
        var bgStyle = 'bg-white/20 backdrop-blur-md border border-white/30';
        var iconColor = 'text-white';
        
        // Use consistent shape
        return '<div id="' + iconId + '" class="flex flex-col items-center gap-1 group cursor-pointer transition transform hover:scale-105 active:scale-95" onclick="' + clickAction + '">' +
                '<div class="w-[58px] h-[58px] ' + bgStyle + ' rounded-[16px] flex items-center justify-center text-white shadow-lg shadow-black/5 transition">' +
                '<i data-lucide="' + icon + '" class="w-7 h-7 drop-shadow-sm"></i>' +
                '</div>' +
                '<span class="text-[10px] font-medium text-white tracking-wide drop-shadow-md capitalize">' + icon + '</span>' +
                // Badge placeholder (appended via JS)
                '</div>';
    }).join('');

    // Dock Apps (subset)
    var dockAppsHtml = ['phone', 'message-circle', 'search', 'music'].map(function(icon) {
         var clickAction = "";
         // ... simplified reuse logic ...
         if(pendingNode && ((icon === 'mail' && pendingNode.type === 'email') || (icon === 'message-circle' && pendingNode.type === 'chat') || (icon === 'search' && pendingNode.type === 'search') || (icon === 'phone' && pendingNode.type === 'phone'))) {
             clickAction = "openApp('" + pendingNode.id + "')";
         }
         
         var bgClass = 'bg-white/20'; // Default
         if(icon === 'phone') bgClass = 'bg-green-500/90';
         if(icon === 'message-circle') bgClass = 'bg-green-400/90';
         
         return '<div class="flex flex-col items-center group cursor-pointer transition transform hover:scale-110 active:scale-95" onclick="' + clickAction + '">' +
                 '<div class="w-[58px] h-[58px] ' + bgClass + ' backdrop-blur-md border border-white/20 rounded-[16px] flex items-center justify-center text-white shadow-lg">' +
                 '<i data-lucide="' + icon + '" class="w-7 h-7 text-white drop-shadow-sm"></i>' +
                 '</div>' +
                 '</div>';
    }).join('');

    return '<div class="h-full w-full mesh-bg flex flex-col pt-12 relative overflow-hidden">' +
           // Status Bar Blur
           '<div class="absolute top-0 w-full h-8 bg-black/10 backdrop-blur-[2px] z-10"></div>' +
           // Main Content
           notifHTML +
           '<div class="flex-1 grid grid-cols-4 content-start gap-x-4 gap-y-6 p-6">' +
           appsHtml +
           '</div>' +
           // Dock
           '<div class="p-4 pb-8 mb-2 mx-4">' +
           '<div class="bg-white/20 backdrop-blur-xl border border-white/20 rounded-[28px] p-4 flex justify-around items-center shadow-[0_8px_32px_rgba(0,0,0,0.2)]">' +
           dockAppsHtml +
           '</div>' +
           '</div>' +
           '</div>';
}


function renderVirtualInbox(root) {
    let html = \`
        <div class="bg-gray-100 h-screen flex flex-col pt-8">
             <div class="bg-white/90 backdrop-blur-md border-b px-4 py-3 flex justify-between items-center sticky top-0 z-10 shadow-sm text-slate-800">
                <button class="text-blue-600 font-bold flex items-center gap-1" onclick="currentNodeId='virtual_home'; render();">
                    <i data-lucide="chevron-left" class="w-5 h-5"></i> ホーム
                </button>
                <span class="font-bold">受信トレイ</span>
                <span class="w-12 text-right text-blue-600 font-medium text-sm" onclick="render()">更新</span>
            </div>
            <div class="p-0 flex-1 overflow-y-auto">
    \`;
    
    let emails = [];
    if (pendingNode && pendingNode.type === 'email') {
         emails.push({ ...pendingNode, unread: true });
    }
    if (lastEmailId && (!pendingNode || pendingNode.id !== lastEmailId)) {
         const last = gameData.nodes.find(n => n.id === lastEmailId);
         if (last) emails.push({ ...last, unread: false });
    }
    
    if (emails.length === 0) {
        html += '<div class="p-10 text-center text-gray-400 text-sm mt-10">メッセージはありません</div>';
    } else {
         emails.forEach(node => {
             const preview = node.body ? node.body.substring(0, 40).replace(/\\n/g, ' ') + '...' : '';
             html += \`
                <div class="bg-white border-b pl-4 pr-3 py-3 flex gap-3 active:bg-gray-50 cursor-pointer transition" onclick="openApp('\${node.id}')">
                     <div class="mt-2 w-2.5 h-2.5 rounded-full \${node.unread ? 'bg-blue-600' : 'bg-transparent'} flex-shrink-0"></div>
                     <div class="flex-1 min-w-0">
                         <div class="flex justify-between mb-0.5 items-baseline">
                             <div class="font-bold text-base text-slate-900 truncate">\${node.sender}</div>
                             <div class="text-xs text-slate-400">Now</div>
                         </div>
                         <div class="font-medium text-sm text-slate-800 mb-0.5 truncate">\${node.subject}</div>
                         <div class="text-xs text-slate-500 line-clamp-2 leading-tight">\${preview}</div>
                     </div>
                     <div class="flex items-center text-slate-300"><i data-lucide="chevron-right" class="w-5 h-5"></i></div>
                </div>
             \`;
         });
    }

    html += '</div></div>';
    root.innerHTML = html;
    if(window.lucide && window.lucide.createIcons) {
        window.lucide.createIcons();
    }
}

function renderVirtualHome(root, homeNode) {
    notificationArrived = false; // Reset notification state
    const node = homeNode || {};
    
    root.innerHTML = '<div class="w-full h-full fade-in relative">' + 
                     '<div class="h-6 bg-white/0 absolute w-full top-0 flex justify-between px-4 pt-1 z-50 text-xs font-bold pointer-events-none text-white"><span>' + getFormattedTime() + '</span><span>100%</span></div>' + 
                     getHomeHTML(node) + 
                     '</div>';
    if(window.lucide && window.lucide.createIcons) {
        window.lucide.createIcons();
    }

    // Notification Delay Logic - use game settings or default 3 seconds
    const notifDelay = (gameData.gameSettings && gameData.gameSettings.notificationDelay) ? gameData.gameSettings.notificationDelay * 1000 : 3000;
    
    if (pendingNode) {
        setTimeout(function() {
            notificationArrived = true;
            
            // Show Notification Banner
            var notif = document.getElementById('home-notif');
            if(notif) notif.classList.add('show');
            
            // Add Badge to Icon
            var iconType = 'mail'; // default
            if(pendingNode.type === 'chat') iconType = 'message-circle';
            if(pendingNode.type === 'search') iconType = 'search';
            if(pendingNode.type === 'email') iconType = 'mail';
            
            var iconEl = document.getElementById('app-icon-' + iconType);
            if(iconEl) {
                var badge = document.createElement('div');
                badge.className = 'absolute top-0 right-1 w-4 h-4 bg-red-500 rounded-full border-2 border-white fade-in';
                iconEl.appendChild(badge);
            }
        }, notifDelay);
    }
}

// --- ロジックヘルパー ---
// 次のノードへ遷移する
function triggerNext(nextId) {
    if(!nextId) return;
    
    const nextNode = gameData.nodes.find(n => n.id === nextId);
    
    // Check for Notification Interception
    if(nextNode && (nextNode.type === 'email' || nextNode.type === 'chat')) {
        pendingNode = nextNode;
        currentNodeId = 'virtual_home';
        render();
        return;
    }

    currentNodeId = nextId;
    render();
}

function handleFormSubmit(nextId) {
    const node = gameData.nodes.find(n => n.id === currentNodeId);
    
    // Save User Name
    const nameInput = document.getElementById('form-name-input');
    if (nameInput && nameInput.value) {
        window.currentPlayerName = nameInput.value;
    }

    alert(node.successMessage || "送信しました");
    triggerNext(nextId);
}

function handleSearch() {
    const input = document.getElementById('search-input').value;
    const node = gameData.nodes.find(n => n.id === currentNodeId);
    if(input.includes(node.query)) {
        triggerNext(node.next);
    } else {
        alert('検索結果が見つかりません。ヒントを確認してください。');
    }
}

function downloadCertificate() {
    const element = document.getElementById('certificate-container');
    if(!element) return;
    
    html2canvas(element).then(canvas => {
        const link = document.createElement('a');
        link.download = 'certificate.png';
        link.href = canvas.toDataURL();
        link.click();
    }).catch(err => {
        alert("保存に失敗しました: " + err);
    });
}

function startCall() {
    document.getElementById('incoming-ui').classList.add('hidden');
    document.getElementById('call-active-ui').classList.remove('hidden');
    
    const node = gameData.nodes.find(n => n.id === currentNodeId);
    
    // Determine which audio to play based on score
    const threshold = node.scoreThreshold !== undefined ? parseInt(node.scoreThreshold) : 60; 
    const isPass = gameScore >= threshold;
    const audioSrc = isPass ? node.audioGood : node.audioBad;
    
    // Timer Logic
    let seconds = 0;
    const timerEl = document.getElementById('active-timer');
    const timerInterval = setInterval(() => {
        seconds++;
        const mins = Math.floor(seconds / 60).toString().padStart(2, '0');
        const secs = (seconds % 60).toString().padStart(2, '0');
        if(timerEl) timerEl.textContent = mins + ':' + secs;
    }, 1000);

    const finishCall = () => {
        clearInterval(timerInterval);
        triggerNext(node.next);
    };

    if (audioSrc || node.audio) {
        const src = audioSrc || node.audio;
        const audio = new Audio(src);
        
        // Wait for audio to end before finishing
        audio.onended = finishCall;
        
        audio.play().catch(e => {
            console.log("Audio play failed:", e);
            // Fallback if audio fails
            setTimeout(finishCall, node.duration || 3000);
        });
    } else {
        // No audio, use duration
        setTimeout(finishCall, node.duration || 3000);
    }
}

async function handleChatSend() {
    try {
    const inputEl = document.getElementById('chat-input');
    const text = inputEl.value;
    if(!text) return;

    const node = gameData.nodes.find(n => n.id === currentNodeId);
    
    // Add User Message
    chatHistory.push({sender: 'me', text: text});
    inputEl.value = '';
    render();

    chatCount++;

    // CHECK EXIT CONDITION
    let shouldExit = false;
    if (node.exitCondition === 'keyword' && text.includes(node.exitValue)) shouldExit = true;
    if (node.exitCondition === 'count' && chatCount >= parseInt(node.exitValue || 3)) shouldExit = true;

    if (shouldExit) {
        if (node.chatMode === 'ai' && node.passNext) {
            // Perform Evaluation
            await evaluateChat(node);
        } else {
            setTimeout(() => triggerNext(node.next), 1000);
        }
        return;
    }

    // GENERATE REPLY
    let replyText = "...";

    if (node.chatMode === 'simple') {
        setTimeout(() => triggerNext(node.next), 1000);
        return;
    } 
    else if (node.chatMode === 'rule') {
        const rules = typeof node.rules === 'string' ? JSON.parse(node.rules || '[]') : (node.rules || []);
        const match = rules.find(r => text.includes(r.key));
        replyText = match ? match.res : "なるほど、他には？"; 
    } 
    else if (node.chatMode === 'ai') {
        // Gemini API Call
        let key = node.apiKey || gameData.globalApiKey;
        if(!key) {
            const userInputKey = document.getElementById('user-api-key');
            if(userInputKey) key = userInputKey.value;
        }
        
        if(!key) {
            replyText = "[System] API Keyが必要です。";
        } else {
            try {
                const model = node.modelName || gameData.gameSettings?.geminiModel || 'gemini-2.5-flash';
                // Use comprehensive system prompt (set during game generation)
                let sysPrompt = node.systemPrompt || "";
                
                // Fallback: Build from ICE data if no system prompt
                if(!sysPrompt && node.useIcePrompt && gameData.ice) {
                     const ice = gameData.ice;
                     const char = gameData.character || {};
                     const missions = gameData.missions || [];
                     
                     const rubricText = (ice.rubricMatrix || []).map(r => "- [" + r.category + "] I: " + r.i_text + ", C: " + r.c_text + ", E: " + r.e_text).join('\\n');
                     const missionText = missions.map((m, i) => "フェーズ" + (i+1) + " [" + m.iceLevel + "]: " + m.name + " - SOS: " + m.characterSOS + " ").join('\\n');
                     
                     sysPrompt = "あなたは「" + (char.name || 'キャラクター') + "」です。\\\\n" +
                                 "性格: " + (char.personality || '好奇心旺盛') + "\\\\n" +
                                 "場所: " + (char.location || '学校') + "\\\\n\\\\n" +
                                 "学習目標:\\\\n" +
                                 "I(基礎): " + ice.ideas.q + "\\\\n" +
                                 "C(関連): " + ice.connections.q + "\\\\n" +
                                 "E(応用): " + ice.extensions.q + "\\\\n\\\\n" +
                                 "ミッション構成:\\\\n" + missionText + "\\\\n\\\\n" +
                                 "ルーブリック:\\\\n" + rubricText + "\\\\n\\\\n" +
                                 "【重要】必ず50文字以内で返答してください。キャラクターの口調を維持し、以下のステップで会話を進めてください。\\\\n" +
                                 "1. まず、自分が直面している問題を「助けを求める言葉（SOS）」として伝えてください。\\\\n" +
                                 "2. 次に、ユーザーに対して「I（基礎知識）」について確認する質問を投げかけてください。\\\\n" +
                                 "3. その後、ユーザーの回答に応じて C→E の順で学習を進めてください。\\\\n" +
                                 "Eレベルまで到達したら[[END]] を付けてください。";
                }
                
                // AUTO-END INSTRUCTION
                sysPrompt += "\\\\n\\\\n[システム指示]\\\\n・会話が終わる場合以外は、必ず最後に「質問」または「回答を促す言葉」で終えてください。\\\\n・複数の吹き出しに分けたい場合は、文中に ||| という記号を入れて区切ってください。\\\\n・会話が完了したら返答の最後に [[END]] を付けてください。";

                // Append chat history for context
                const historyText = chatHistory.map(m => (m.sender === 'me' ? '助言者: ' : 'キャラクター: ') + m.text).join('\\n');

                const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + key, {
            method: 'POST',
                headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
        contents: [
            { role: "user", parts: [{ text: sysPrompt + "\\n\\n[会話履歴]\\n" + historyText + "\\n\\nキャラクター（50文字以内で返答）:" }] }
        ],
        generationConfig: {
            maxOutputTokens: 8192
        }
    })
});
const data = await response.json();
if (data.error) {
    throw new Error(data.error.message || "API Error");
}

if (!data.candidates || data.candidates.length === 0) {
    if (data.promptFeedback) {
        throw new Error("Blocked by Prompt Feedback: " + JSON.stringify(data.promptFeedback));
    }
    throw new Error("No candidates returned. Response: " + JSON.stringify(data));
}

const candidate = data.candidates[0];
// Allow MAX_TOKENS for chat, as partial text is better than error
if (candidate.finishReason && candidate.finishReason !== "STOP" && candidate.finishReason !== "MAX_TOKENS") {
    throw new Error("Generation stopped. Reason: " + candidate.finishReason);
}

let rawText = candidate.content?.parts?.[0]?.text;
if (!rawText) {
    throw new Error("No text in response. Candidate: " + JSON.stringify(candidate));
}

// CHECK FOR END SIGNAL
if (rawText.includes('[[END]]')) {
    shouldExit = true;
    rawText = rawText.replace('[[END]]', '').trim();
}
replyText = rawText;

            } catch (e) {
    console.error(e);
    replyText = "Error: " + e.message;
}
        }
    }

// Add Reply (Multi-Bubble Support)
const messages = replyText.split('|||').map(t => t.trim()).filter(t => t);

// Function to add messages sequentially
const addMessagesSequentially = (index) => {
    if (index >= messages.length) {
        // All messages added, check for exit
        if (shouldExit) {
            setTimeout(() => {
                if (node.chatMode === 'ai' && node.passNext) {
                    // Skip evaluation here, go to Ending first
                    triggerNext(node.passNext);
                } else {
                    triggerNext(node.next);
                }
            }, 2000);
        }
        return;
    }

    chatHistory.push({ sender: 'them', text: messages[index] });
    render(); // Re-render chat view

    // Scroll to bottom
    const chatContainer = document.getElementById('chat-messages');
    if (chatContainer) chatContainer.scrollTop = chatContainer.scrollHeight;

    // Schedule next message
    setTimeout(() => addMessagesSequentially(index + 1), 1000);
};

// Start adding messages with initial delay
setTimeout(() => addMessagesSequentially(0), 1000);
} catch(e) { alert("Error: " + e.message); }
}

// AIによるチャット評価処理 (学びの評価に基づく)
async function evaluateChat(node, nextIdOverride) {
    const loading = document.getElementById('chat-loading');
    // If not in chat view, we might need a global loading overlay or just use the one if available
    // For now, let's assume we can find it or create a temporary one
    if (loading) {
        loading.classList.remove('hidden');
        loading.innerHTML = '<div class="bg-white p-4 rounded shadow-lg text-xs font-bold flex items-center gap-2"><div class="w-4 h-4 border-2 border-blue-500 rounded-full animate-spin border-t-transparent"></div>AI評価中...</div>';
    } else {
        // Create overlay if missing (e.g. called from Ending screen)
        const overlay = document.createElement('div');
        overlay.id = 'temp-loading';
        overlay.className = 'fixed inset-0 bg-black/80 z-50 flex items-center justify-center text-white font-bold';
        overlay.innerHTML = '<div class="flex flex-col items-center gap-4"><div class="w-8 h-8 border-4 border-blue-500 rounded-full animate-spin border-t-transparent"></div><div>AI評価中...</div></div>';
        document.body.appendChild(overlay);
    }

    let key = node.apiKey || gameData.globalApiKey;
    if (!key) {
        const userInputKey = document.getElementById('user-api-key');
        if (userInputKey) key = userInputKey.value;
    }

    try {
        const model = node.modelName || gameData.gameSettings?.geminiModel || 'gemini-2.5-flash';
        const ice = gameData.ice;
        // Build rubric details for evaluator
        const rubricDetails = (ice.rubricMatrix || []).map(r =>
        \`Category: \${r.category} (Max Points: I=\${r.i_score}, C=\${r.c_score}, E=\${r.e_score})\nCriteria: I=\${r.i_text}, C=\${r.c_text}, E=\${r.e_text}\`
        ).join('\\n\\n');

        const historyText = (chatHistory || []).map(m => {
            const role = m.sender === 'me' ? 'Teacher' : 'Student';
            const content = m.text ? m.text.replace(/\\\`/g, "'") : '(empty)';
            return role + ': ' + content;
        }).join('\\n');

console.log("Debug: History Length", chatHistory.length);
console.log("Debug: History Text", historyText);

if (!historyText) {
    console.warn("Chat history is empty during evaluation");
}

const evalPrompt = \`
            以下の会話履歴と評価ルーブリックに基づいて、「ユーザー」のパフォーマンスを評価してください。
            
            [会話履歴]
            \${historyText || '(会話履歴なし)'}

            [評価ルーブリック]
            \${rubricDetails}

            以下の構造を持つJSONオブジェクトのみを出力してください（マークダウンは不要です）。
            必ず日本語で出力してください。
            【重要】reason, good, improvementはそれぞれ必ず400文字以内で簡潔にまとめてください。
            {
                "totalScore": 数値 (0-100),
                "reason": "評価の要約（日本語、400文字以内）",
                "feedback": {
                    "good": "良かった点（日本語で具体的に、400文字以内）",
                    "improvement": "改善点とアドバイス（日本語で具体的に、400文字以内）"
                },
                "details": {
                    "CategoryName1": { "I": score, "C": score, "E": score },
                    "CategoryName2": { "I": score, "C": score, "E": score }
                }
            }
        \`;

        const response = await fetch(\`https://generativelanguage.googleapis.com/v1beta/models/\${model}:generateContent?key=\${key}\`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [
                    { role: "user", parts: [{ text: evalPrompt }] }
                ],
                generationConfig: {
                    maxOutputTokens: 8192
                }
            })
        });
        const data = await response.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        
        // Parse JSON (handle potential markdown fences)
        const jsonStr = text.replace(/\\\`\\\`\\\`json/g, '').replace(/\\\`\\\`\\\`/g, '').trim();
        const result = JSON.parse(jsonStr);

        // --- SCORING RE-CALCULATION (Avoid AI Math Errors and Over-Scoring) ---
        // AIが返した合計点(totalScore)は信頼せず、個別の詳細スコアを積み上げて再計算する。
        // また、設定された最大点数を超えないようにクランプ処理を行う。
        
        // Initialize re-calculated score
        let calculatedTotalScore = 0;
        
        // Ensure structure exists
        if(!result.details) result.details = {};

        // Rubric Matrixに基づいて正確に計算
        // ICEモデルの評価ロジック:
        // 各カテゴリごとに I(Ideas/基礎), C(Connections/関連), E(Extensions/応用) の3つの観点で評価する。
        // それぞれに配点があり(デフォルト10点ずつなど)、それらの合計がカテゴリのスコアとなる。
        // 全カテゴリのスコアの合計が、ゲーム全体の総合評価(Total Score)となる。
        (gameData.ice.rubricMatrix || []).forEach(row => {
            const cat = row.category;
            const maxI = parseInt(row.i_score) || 0;
            const maxC = parseInt(row.c_score) || 0;
            const maxE = parseInt(row.e_score) || 0;

            // Get AI scores (default to 0 if missing)
            let detail = result.details[cat] || { I: 0, C: 0, E: 0 };
            
            // Clamp scores (AIが最大点より大きい値を返した場合の補正)
            let scoreI = Math.min(detail.I || 0, maxI);
            let scoreC = Math.min(detail.C || 0, maxC);
            let scoreE = Math.min(detail.E || 0, maxE);

            // Update result object with corrected values
            if(!result.details[cat]) result.details[cat] = {};
            // Ensure integer
            result.details[cat].I = scoreI;
            result.details[cat].C = scoreC;
            result.details[cat].E = scoreE;

            // Add to total
            calculatedTotalScore += (scoreI + scoreC + scoreE);
        });

        // Apply calculated score
        gameScore = calculatedTotalScore;
        result.totalScore = calculatedTotalScore; // Sync AI result with reality
        scoreDetails = result;

        console.log("Calculated Score:", gameScore);

        // Determine route
        const threshold = parseInt(node.scoreThreshold) || 60;
        const nextId = nextIdOverride || (gameScore >= threshold ? node.passNext : node.failNext);
        
        // Update the target node's isGood status based on score
        const targetNode = gameData.nodes.find(n => n.id === nextId);
        if(targetNode && targetNode.type === 'result') {
            targetNode.isGood = gameScore >= threshold;
        }

        triggerNext(nextId);

    } catch(e) {
        console.error("Evaluation failed", e);
        alert("採点エラーが発生しました。次に進みます。");
        triggerNext(nextIdOverride || node.next); // Fallback
    } finally {
        if(loading) loading.classList.add('hidden');
        const tempOverlay = document.getElementById('temp-loading');
        if(tempOverlay) tempOverlay.remove();
    }
}

window.gameTrigger = function(id) { triggerNext(id); };

// Start
window.onload = render;
`;

    return `<!DOCTYPE html>
<html lang="ja">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <title>${data.meta.title}</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <script src="https://unpkg.com/lucide@latest"></script>
    <script src="https://html2canvas.hertzen.com/dist/html2canvas.min.js"></script>
    <style>
        /* iOS height fix */
        html, body { 
            height: 100%; 
            height: -webkit-fill-available;
        }
        body { 
            background: #0f172a; 
            display: flex; 
            align-items: center; 
            justify-content: center; 
            min-height: 100vh;
            min-height: -webkit-fill-available;
            font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Inter', sans-serif; 
            overflow: hidden;
            /* Prevent pull-to-refresh and overscroll */
            overscroll-behavior: none;
            -webkit-overflow-scrolling: touch;
            /* Safe area support */
            padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
        }
        .device-frame { 
            width: 100%; 
            max-width: 400px; 
            height: 100%; 
            height: -webkit-fill-available;
            max-height: 800px; 
            background: white; 
            position: relative; 
            overflow: hidden; 
            display: flex; 
            flex-direction: column;
            /* Touch optimization */
            touch-action: pan-y;
            -webkit-touch-callout: none;
            -webkit-user-select: none;
            user-select: none;
        }
        /* Desktop only: Show device frame */
        @media(min-width: 1025px) { 
            .device-frame { 
                height: 85vh; 
                border-radius: 40px; 
                box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1); 
                border: 8px solid #334155; 
            } 
        }
        /* Mobile/Tablet: Full screen on phones and tablets */
        @media(max-width: 1024px) { 
            .device-frame { 
                max-width: none;
                max-height: none; 
                border-radius: 0; 
                height: 100%;
                height: -webkit-fill-available;
            }
            body {
                padding: 0;
            }
        }
        
        /* Mesh Background */
        .mesh-bg {
            background-color: #f5f5f7;
            background-image:
                radial-gradient(at 40% 20%, hsla(28, 100%, 74%, 1) 0px, transparent 50%),
                radial-gradient(at 80% 0%, hsla(189, 100%, 56%, 1) 0px, transparent 50%),
                radial-gradient(at 0% 50%, hsla(340, 100%, 76%, 1) 0px, transparent 50%),
                radial-gradient(at 80% 50%, hsla(240, 100%, 70%, 1) 0px, transparent 50%),
                radial-gradient(at 0% 100%, hsla(22, 100%, 77%, 1) 0px, transparent 50%);
            background-size: 200% 200%;
            animation: meshGradient 20s ease infinite;
        }
        @keyframes meshGradient {
            0% { background-position: 0% 50%; }
            50% { background-position: 100% 50%; }
            100% { background-position: 0% 50%; }
        }

        .fade-in { animation: fadeIn 0.5s ease-out; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        
        .notification { position: absolute; top: 10px; left: 10px; right: 10px; background: rgba(255,255,255,0.85); padding: 12px; border-radius: 18px; box-shadow: 0 8px 32px rgba(0,0,0,0.1); transform: translateY(-150%); transition: transform 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275); z-index: 100; display: flex; gap: 12px; backdrop-filter: blur(12px); border: 1px solid rgba(255,255,255,0.4); cursor: pointer; }
        .notification.show { transform: translateY(0); }
        
        /* Utilities */
        .glass-panel { background: rgba(255, 255, 255, 0.65); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); border: 1px solid rgba(255, 255, 255, 0.3); box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }
        .scrollbar-hide::-webkit-scrollbar { display: none; }
        
        /* Glitch Effect - SF Style */
        .glitch-container { position: relative; width: 100%; height: 100%; background: black; overflow: hidden; }
        .glitch-text { position: relative; color: white; font-size: 24px; font-weight: bold; animation: glitch 0.3s infinite; text-shadow: 2px 0 red, -2px 0 blue; }
        .glitch-layer { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: transparent; }
        .glitch-layer::before, .glitch-layer::after { content: ""; position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: black; opacity: 0.1; }
        .glitch-layer::before { background: rgba(0, 255, 255, 0.2); animation: glitch-anim-1 0.2s infinite linear alternate-reverse; }
        .glitch-layer::after { background: rgba(255, 0, 0, 0.2); animation: glitch-anim-2 0.2s infinite linear alternate-reverse; }
        
        @keyframes glitch-anim-1 {
            0% { clip-path: inset(20% 0 80% 0); transform: translate(-5px, 2px); }
            20% { clip-path: inset(60% 0 10% 0); transform: translate(5px, -2px); }
            40% { clip-path: inset(40% 0 50% 0); transform: translate(-5px, 2px); }
            60% { clip-path: inset(80% 0 5% 0); transform: translate(5px, -2px); }
            80% { clip-path: inset(10% 0 60% 0); transform: translate(-5px, 1px); }
            100% { clip-path: inset(30% 0 40% 0); transform: translate(5px, -1px); }
        }
        @keyframes glitch-anim-2 {
            0% { clip-path: inset(10% 0 60% 0); transform: translate(5px, -2px); }
            20% { clip-path: inset(30% 0 20% 0); transform: translate(-5px, 2px); }
            40% { clip-path: inset(70% 0 10% 0); transform: translate(5px, -2px); }
            60% { clip-path: inset(20% 0 50% 0); transform: translate(-5px, 2px); }
            80% { clip-path: inset(50% 0 30% 0); transform: translate(5px, -1px); }
            100% { clip-path: inset(0% 0 80% 0); transform: translate(-5px, 1px); }
        }
        
        /* Scanline */
        .scanline { width: 100%; height: 100px; z-index: 10; background: linear-gradient(0deg, rgba(0,0,0,0) 0%, rgba(255, 255, 255, 0.05) 50%, rgba(0,0,0,0) 100%); opacity: 0.1; position: absolute; bottom: 100%; animation: scanline 10s linear infinite; pointer-events: none; }
        @keyframes scanline { 0% { bottom: 100%; } 100% { bottom: -100%; } }

        /* Credits Scroll */
        .credits-scroll { position: absolute; bottom: -100%; width: 100%; text-align: center; color: white; animation: scrollUp 12s linear forwards; }
        @keyframes scrollUp { 
            0% { bottom: -50%; opacity: 0; } 
            10% { opacity: 1; }
            90% { opacity: 1; }
            100% { bottom: 100%; opacity: 0; } 
        }

        /* Certificate */
        .certificate-wrapper { width: 100%; overflow-x: auto; padding: 10px; box-sizing: border-box; }
        .certificate { border: 8px double #B8860B; padding: 20px; background: #fffaf0; text-align: center; font-family: 'serif'; position: relative; margin-bottom: 20px; color: #333; min-width: 300px; }
        .certificate h2 { font-size: 24px; color: #B8860B; border-bottom: 2px solid #B8860B; display: inline-block; padding-bottom: 5px; margin-bottom: 20px; }
        .certificate .recipient { font-size: 20px; font-weight: bold; margin: 20px 0; border-bottom: 1px solid #333; display: inline-block; min-width: 200px; }
        .certificate .text { font-size: 14px; line-height: 2; margin-bottom: 30px; white-space: pre-wrap; }
        .certificate .date { text-align: right; font-size: 12px; margin-top: 20px; }
        .certificate .signature { text-align: right; font-size: 14px; font-weight: bold; margin-top: 10px; }
        .certificate-seal { position: absolute; bottom: 20px; left: 20px; width: 60px; height: 60px; border-radius: 50%; border: 2px solid #B8860B; display: flex; items-center; justify-content: center; color: #B8860B; font-weight: bold; font-size: 10px; transform: rotate(-15deg); opacity: 0.8; }
    </style>
</head>
<body>
    <div class="device-frame" id="app-root"></div>
    <script>
        ${scriptContent}
    <\/script>
</body>
</html>`;
}

// Initialize App
init();
// Function to inject Gemini Model input into the sidebar
function renderSidebarExtras() {
    const keyInput = document.getElementById('global-api-key');
    if (!keyInput) return;

    const container = keyInput.parentElement;
    if (!container) return;

    // Check if already exists
    if (document.getElementById('sidebar-model-name')) return;

    // Create wrapper
    const wrapper = document.createElement('div');
    wrapper.className = "mt-4";

    // Create Label
    const label = document.createElement('label');
    label.className = "text-[10px] text-slate-500 font-mono mb-1 block";
    label.textContent = "GEMINI MODEL";

    // Create Input
    const input = document.createElement('input');
    input.type = "text";
    input.id = "sidebar-model-name";
    input.className = "w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 text-xs text-cyber-cyan font-mono focus:outline-none focus:border-cyber-cyan transition";
    input.placeholder = "gemini-2.5-flash";
    input.value = projectData.gameSettings?.geminiModel || 'gemini-2.5-flash';

    // Sync Logic
    input.oninput = function () {
        if (!projectData.gameSettings) projectData.gameSettings = {};
        projectData.gameSettings.geminiModel = this.value;

        // Also update the input in Step 3 if it exists
        const step3Input = document.querySelector('input[placeholder="例: gemini-2.5-flash"]');
        if (step3Input) {
            step3Input.value = this.value;
        }
    };

    wrapper.appendChild(label);
    wrapper.appendChild(input);

    // Append INSIDE the container to match width and padding
    container.appendChild(wrapper);
}

// ==========================================
// AI Assistant Floating UI
// ==========================================
function renderFloatingAIButton() {
    // Already exists check
    if (document.getElementById('ai-fab')) return;

    let container = document.getElementById('ai-floating-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'ai-floating-container';
        // Initially hidden if start screen is visible
        const startScreen = document.getElementById('start-screen');
        if (startScreen && getComputedStyle(startScreen).display !== 'none') {
            container.classList.add('hidden');
        }
        document.body.appendChild(container);
    }

    container.innerHTML = `
        <!-- Floating Action Button -->
        <button id="ai-fab" onclick="openAIModal()" class="fixed bottom-32 right-8 w-16 h-16 bg-gradient-to-r from-cyber-cyan to-blue-500 rounded-full shadow-[0_0_20px_rgba(6,182,212,0.4)] flex items-center justify-center text-white hover:scale-110 transition-transform z-50 group">
            <i data-lucide="sparkles" class="w-8 h-8 group-hover:rotate-12 transition-transform"></i>
            <div class="absolute -top-10 right-0 bg-white dark:bg-slate-800 text-slate-800 dark:text-white text-xs px-3 py-1 rounded shadow-lg opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">
                AI設計アシスタント
            </div>
        </button>

        <!-- AI Modal -->
        <div id="ai-modal" class="fixed inset-0 z-[60] hidden">
            <div class="absolute inset-0 bg-black/50 backdrop-blur-sm" onclick="closeAIModal()"></div>
            <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-lg p-6">
                <div class="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-cyber-cyan/30 overflow-hidden animate-in fade-in zoom-in duration-200">
                    <!-- Header -->
                    <div class="bg-gradient-to-r from-cyber-cyan/10 to-blue-500/10 p-4 border-b border-cyber-cyan/20 flex items-center gap-3">
                        <div class="p-2 bg-cyber-cyan/20 rounded-lg text-cyber-cyan">
                            <i data-lucide="bot" class="w-6 h-6"></i>
                        </div>
                        <div>
                            <h3 class="font-bold text-lg text-slate-800 dark:text-white" id="ai-modal-title">AI設計アシスタント</h3>
                            <p class="text-xs text-slate-500 dark:text-slate-400" id="ai-modal-subtitle">AI Architect</p>
                        </div>
                        <button onclick="closeAIModal()" class="ml-auto text-slate-400 hover:text-slate-600 dark:hover:text-white">
                            <i data-lucide="x" class="w-5 h-5"></i>
                        </button>
                    </div>
                    
                    <!-- Body (Dynamic Content) -->
                    <div id="ai-modal-body" class="p-6">
                        <!-- Content injected via JS -->
                    </div>
                </div>
            </div>
        </div>
    `;
    lucide.createIcons();
}

function openAIModal() {
    const modal = document.getElementById('ai-modal');
    if (!modal) return;

    // Determine context
    const body = document.getElementById('ai-modal-body');
    const title = document.getElementById('ai-modal-title');
    const subtitle = document.getElementById('ai-modal-subtitle');

    let contextTitle = 'AI設計アシスタント';
    let contextSub = 'プロジェクト全体のサポート';
    let actionFn = 'generateIceWithAI()'; // Default fallback
    let placeholder = '例：小学校の交通安全、新人研修の名刺交換...';
    let label = '学習テーマ (Learning Topic)';
    let extraHtml = ''; // For additional UI elements (like chips)

    // Context Switching
    if (currentStep === 0) { // Step 1: Goal
        contextTitle = '目標設定AI';
        contextSub = 'Before/Afterの言語化サポート';
        actionFn = 'generateIceWithAI()';
        placeholder = '例：歴史が苦手な生徒が、地元の史跡に興味を持つようになる';
        label = 'このプロジェクトを通じて、対象者にどのような変化を起こしたいですか？';
    } else if (currentStep === 1) { // Step 2: ICE
        contextTitle = '学習設計AI';
        contextSub = 'ICEモデル・ルーブリック生成';
        actionFn = 'generateIceWithAI()';
        placeholder = '例：小学校の交通安全、新人研修の名刺交換、防災訓練...';
        label = 'このプロジェクトの「学習テーマ」を教えてください';
    } else if (currentStep === 2) { // Step 3: Scenario
        const tab = window.step3ActiveTab || 'character';


        if (tab === 'character') {
            contextTitle = 'キャラクター生成AI';
            contextSub = '詳細設定・バックストーリー自動生成';
            actionFn = 'generateCharacterWithAI()';
            placeholder = '例: 正義感の強い高校生、未来から来た猫型ロボット...';
            label = 'どんなキャラクター（相棒）を作りたいですか？特徴や役割を入力してください';
        } else if (tab === 'missions') {
            contextTitle = 'ストーリー作成AI';
            contextSub = '学習内容をミステリー（謎）に変換';
            actionFn = 'generateMissionWithAI()';
            placeholder = '（下のボタンからパターンを選ぶか、自由に要望を入力してください）';
            label = '変換したい学習内容や、作りたい物語の雰囲気があれば教えてください';

            // Add Pattern Chips
            extraHtml = `
                <div class="mt-4 mb-2">
                    <label class="text-xs font-bold text-slate-500 mb-2 block">物語の鉄板パターンから選ぶ:</label>
                    <div class="grid grid-cols-3 gap-2">
                        <button onclick="document.getElementById('ai-prompt-input').value = '【パターン: 異変 (Glitch)】日常のルールが壊れる現象（例: 重力が消える、歴史が変わる）を入れてください。'; generateMissionWithAI()" 
                            class="p-2 rounded-lg bg-pink-50 dark:bg-slate-800 border-2 border-pink-200 dark:border-pink-900 hover:border-pink-500 hover:bg-pink-100 transition text-left group">
                            <div class="text-pink-500 font-bold text-xs mb-1 flex items-center gap-1"><i data-lucide="zap" class="w-3 h-3"></i> 異変 (Glitch)</div>
                            <div class="text-[10px] text-slate-500 leading-tight">世界のルールが壊れる</div>
                        </button>
                        
                        <button onclick="document.getElementById('ai-prompt-input').value = '【パターン: 喪失 (Amnesia)】キャラクターが知識を忘れて生活不能になる（例: 言葉を忘れる）展開を入れてください。'; generateMissionWithAI()" 
                            class="p-2 rounded-lg bg-blue-50 dark:bg-slate-800 border-2 border-blue-200 dark:border-blue-900 hover:border-blue-500 hover:bg-blue-100 transition text-left group">
                            <div class="text-blue-500 font-bold text-xs mb-1 flex items-center gap-1"><i data-lucide="help-circle" class="w-3 h-3"></i> 喪失 (Amnesia)</div>
                            <div class="text-[10px] text-slate-500 leading-tight">知識を忘れて大ピンチ</div>
                        </button>
                        
                        <button onclick="document.getElementById('ai-prompt-input').value = '【パターン: 封印 (Secret)】知識が悪に奪われたり、禁止された世界（例: 音楽禁止令）の物語にしてください。'; generateMissionWithAI()" 
                            class="p-2 rounded-lg bg-purple-50 dark:bg-slate-800 border-2 border-purple-200 dark:border-purple-900 hover:border-purple-500 hover:bg-purple-100 transition text-left group">
                            <div class="text-purple-500 font-bold text-xs mb-1 flex items-center gap-1"><i data-lucide="lock" class="w-3 h-3"></i> 封印 (Secret)</div>
                            <div class="text-[10px] text-slate-500 leading-tight">禁じられた知識の謎</div>
                        </button>
                    </div>
                </div>
            `;
        } else if (tab === 'nodes') {
            contextTitle = 'ゲーム構造生成AI';
            contextSub = 'シナリオフローとノード配置';
            actionFn = 'generateSimpleGameFlow()';
            placeholder = '（現在は自動生成のみ対応しています。そのまま生成ボタンを押してください）';
            label = '簡易シナリオ（オープニング〜エンディング）を自動構築します';
        }
    } else {
        // Fallback for Paper (3) and Build (4)
        contextTitle = 'アイデア広場';
        contextSub = 'プロジェクト全体のサポート';
        actionFn = 'generateIceWithAI()';
        placeholder = '例：謎解きのアイデアが欲しい、タイトルの案が欲しい...';
        label = '今、困っていることや、AIに手伝ってほしいことは何ですか？';
    }

    title.textContent = contextTitle;
    subtitle.textContent = contextSub;

    body.innerHTML = `
        <p class="text-sm text-slate-600 dark:text-slate-300 mb-4 leading-relaxed">
            現在のステップに合わせたAI生成を実行します。
        </p>
        
        <label class="cyber-label mb-2 block">${label}</label>
        
        <!-- Extra Content (Story Patterns) -->
        ${extraHtml}

        <div class="relative">
            <i data-lucide="${currentStep === 2 && window.step3ActiveTab === 'character' ? 'user' : 'search'}" class="absolute left-3 top-3 w-5 h-5 text-slate-400"></i>
            <input type="text" id="ai-prompt-input" 
                class="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 focus:border-cyber-cyan focus:ring-0 text-slate-800 dark:text-white transition-colors"
                placeholder="${placeholder}"
                onkeydown="if(event.key === 'Enter') ${actionFn}">
        </div>

        <div class="mt-6 flex justify-end">
            <button onclick="${actionFn}" class="w-full py-3 bg-gradient-to-r from-cyber-cyan to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-white font-bold rounded-xl shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 transition-transform active:scale-95">
                <i data-lucide="sparkles" class="w-5 h-5"></i>
                AI生成を実行
            </button>
        </div>
    `;

    modal.classList.remove('hidden');

    // Focus input if applicable
    setTimeout(() => {
        const input = document.getElementById('ai-prompt-input');
        if (input) input.focus();
    }, 100);
}

function closeAIModal() {
    const modal = document.getElementById('ai-modal');
    if (modal) modal.classList.add('hidden');
}

// --- AI Mission Generator ---
async function generateMissionWithAI() {
    const promptText = document.getElementById('ai-prompt-input').value;
    const apiKey = globalApiKey;

    if (!apiKey) {
        showToast('APIキー(サイドバー)を入力してください', 'warning');
        return;
    }

    const overlay = document.getElementById('ai-loading-overlay');
    document.getElementById('loading-text').textContent = "ミッションを生成中...";
    overlay.classList.remove('hidden');

    // Context from ICE
    const ice = projectData.ice || { ideas: {}, connections: {}, extensions: {} };

    const prompt = `
        あなたはARG（代替現実ゲーム）のシナリオライターです。
        以下の設定に基づいて、プレイヤーが体験する「ミステリーの物語（全3話）」を構築してください。

        【要件】
        1. **最重要: 「学びの評価（ルーブリック）」の完全網羅**
           - 以下の[ICE学習目標]にある3つのステップ（Ideas, Connections, Extensions）が、そのまま物語の「第1話」「第2話」「第3話」の解決鍵になるようにしてください。
           - **勝手にテーマを変えないでください。** （例: 「カレーの作り方」なら「保存方法」に逃げず、あくまで「作り方（切る・煮る・ルーを入れる）」を謎にしてください）

        2. **冒頭の挨拶（必須指定）**:
           - **第1話の「キャラクターからの相談」の書き出しは、必ず以下のようにしてください**:
             「初めまして、${projectData.character.name || '私'}です。相談員の\\$\{playerName\}さんですよね？ちょっと助けてほしいことがあって...」
           - ※ \`\$\{playerName\}\` はそのまま出力してください。ゲーム内でプレイヤー名に置換されます。

        3. **構成（ルーブリックと物語の対応）**:
            - **第1話 (Ideas対応)**: 基礎知識がないと解決できない事件。
              （目標: ${ice.ideas.goal || '基礎知識'}）
              例: 「野菜の切り方」が分からないと先に進めない、など。
            - **第2話 (Connections対応)**: 手順やつながりの理解が必要な展開。
              （目標: ${ice.connections.goal || 'つながり・手順'}）
              例: 「煮込む順序」を間違えると失敗するトラップ、など。
            - **第3話 (Extensions対応)**: 独自の応用や実践が求められるクライマックス。
              （目標: ${ice.extensions.goal || '応用・実践'}）
              例: 「オリジナルの隠し味」を見つけないと魔王を倒せない、など。

        4. **各設定項目**:
            - situation: 事件の状況（何が起きているか）
            - characterSOS: キャラクターからの相談（プレイヤーへの語りかけ）
            - successResponse: 成功時の喜びの反応
            - failureResponse: 失敗時の励ましの反応
            - advisorAction: ※裏設定として「プレイヤーに調べてほしいこと」を自動生成してください
            - learningKeyword: ※裏設定として「物語の核心となるキーワード」を自動生成してください

        [キャラクター設定]
        名前: ${projectData.character.name || '未設定'}
        性格: ${projectData.character.personality || '未設定'}
        役割: ${projectData.character.role || '未設定'}

        [ユーザーの追加要望]
        ${promptText}

        以下のJSON形式のみを出力してください（マークダウンなし）:
        {
            "missions": [
                {
                    "iceLevel": "第1話",
                    "name": "第1話のタイトル",
                    "situation": "...",
                    "characterSOS": "...",
                    "advisorAction": "...",
                    "successResponse": "...",
                    "failureResponse": "...",
                    "learningKeyword": "..."
                },
                { "iceLevel": "第2話", ... },
                { "iceLevel": "第3話", ... }
            ]
        }
    `;

    try {
        const modelName = projectData.gameSettings?.geminiModel || 'gemini-2.5-flash';
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }] })
        });

        const data = await response.json();
        if (data.error) throw new Error(data.error.message);

        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        const jsonStr = text.replace(/```json/g, '').replace(/```/g, '').trim();
        const result = JSON.parse(jsonStr);

        if (result.missions && Array.isArray(result.missions)) {
            // Add UUIDs
            const newMissions = result.missions.map(m => ({ ...m, id: crypto.randomUUID() }));
            projectData.missions = [...projectData.missions, ...newMissions];
            renderStep();
            showToast(`${newMissions.length}個のミッションを生成しました！`, 'success');
            closeAIModal();
        } else {
            throw new Error("Invalid format");
        }

    } catch (e) {
        console.error('Mission generation error:', e);
        showToast('生成エラー: ' + e.message, 'error');
    } finally {
        overlay.classList.add('hidden');
    }
}

async function generateQuestionsFromRubric() {
    const apiKey = document.getElementById('global-api-key').value || globalApiKey;
    if (!apiKey) {
        showToast('APIキーが設定されていません', 'error');
        return;
    }

    const rubric = projectData.ice.rubricMatrix;
    if (rubric.length === 0) {
        showToast('評価ルーブリック（評価項目）が空です。まずは評価基準を入力してください。', 'warning');
        return;
    }

    const btn = document.querySelector('button[onclick="generateQuestionsFromRubric()"]');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i> 生成中...';
    btn.disabled = true;

    // Construct prompt
    const rubricText = rubric.map(r =>
        `カテゴリ: ${r.category}\nI(基礎): ${r.i_text}\nC(関連): ${r.c_text}\nE(応用): ${r.e_text}`
    ).join('\n---\n');

    const prompt = `
あなたは教育工学の専門家です。以下の「ICEモデルに基づく評価基準（ルーブリック）」をもとに、学習者の理解を確認するための「判断するための質問」を考案してください。

# 入力データ（評価ルーブリック）
${rubricText}

# 指示
1. **具体的な目標 (\`goal\`)**: 入力された「評価ルーブリック」の内容を**そのまま**（、または分かりやすく要約・箇条書きにして）記述してください。AIが勝手に新しい目標を創作しないでください。ユーザーが書いた評価基準＝目標です。
2. **判断する質問 (\`q\`)**: その目標（評価基準）が達成されているかを確認するための、具体的で鋭い質問を作成してください。

# 出力形式
以下のJSON形式で出力してください。Markdownコードブロックは不要です。
{
  "ideas": {
    "goal": "（I:基礎の評価基準をここに反映）",
    "q": "（それを確認する質問）"
  },
  "connections": {
    "goal": "（C:関連の評価基準をここに反映）",
    "q": "（それを確認する質問）"
  },
  "extensions": {
    "goal": "（E:応用の評価基準をここに反映）",
    "q": "（それを確認する質問）"
  }
}
`;

    try {
        const responseText = await generateAIResponse(prompt, apiKey);
        const jsonMatch = responseText.match(/\{.*\}/s);
        const jsonStr = jsonMatch ? jsonMatch[0] : responseText;
        const data = JSON.parse(jsonStr);

        // Update Data & UI
        if (data.ideas) {
            projectData.ice.ideas.goal = data.ideas.goal;
            projectData.ice.ideas.q = data.ideas.q;
            document.getElementById('input-goal-ideas').value = data.ideas.goal;
            document.getElementById('input-q-ideas').value = data.ideas.q;
        }
        if (data.connections) {
            projectData.ice.connections.goal = data.connections.goal;
            projectData.ice.connections.q = data.connections.q;
            document.getElementById('input-goal-connections').value = data.connections.goal;
            document.getElementById('input-q-connections').value = data.connections.q;
        }
        if (data.extensions) {
            projectData.ice.extensions.goal = data.extensions.goal;
            projectData.ice.extensions.q = data.extensions.q;
            document.getElementById('input-goal-extensions').value = data.extensions.goal;
            document.getElementById('input-q-extensions').value = data.extensions.q;
        }

        showToast('ルーブリックから質問と目標を生成しました', 'success');
        saveProjectData();

    } catch (error) {
        console.error('AI Generation Error:', error);
        showToast('生成中にエラーが発生しました: ' + error.message, 'error');
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
        lucide.createIcons();
    }
}

// --- Preview Navigation for Stories UI ---
window.previewNextSlide = function () {
    if (window.previewSlidesData && window.previewCurrentSlide < window.previewSlidesData.length - 1) {
        window.previewCurrentSlide++;
        updatePreview();
    }
};

window.previewPrevSlide = function () {
    if (window.previewSlidesData && window.previewCurrentSlide > 0) {
        window.previewCurrentSlide--;
        updatePreview();
    }
};
