    const CRITERIA = [
      { key: 'gameplay', label: 'Геймплей', color: '#d9ff00' },
      { key: 'visuals', label: 'Визуал', color: '#5ce1e6' },
      { key: 'narrative', label: 'Нарратив', color: '#f472b6' },
      { key: 'audio', label: 'Аудио', color: '#a78bfa' },
      { key: 'emotions', label: 'Эмоции', color: '#fb923c' }
    ];
    const EMOJI_PALETTE = ['🔥', '❤️', '😂', '🤯', '💯', '👑', '🐐', '🗿', '💀', '🤡', '🤮', '💩', '😢', '⚡', '🎯', '🫡'];

    let currentUser = null, users = [], reviews = [], myLibrary = [], libraryPrivate = false, libraryError = '';
    let notifications = [], notifFilter = 'all', notifOpen = false;
    let gamesSubTab = 'best', gamesCatFilter = 'all', gamesSelectedGenres = new Set(), gamesSelectedTags = new Set(), gamesSelectedCommunityTags = new Set(), gamesFiltersOpen = false, gamesShowAllTags = false;
    let userGameLists = [], profileSubTab = 'reviews', profileListSort = 'custom', selectedSwapListId = null, modalMode = 'review';
    let activeView = 'home', profileUserId = null, searchTab = 'all', selectedGame = null, editingReviewId = null, prefetchedRatings = null, lastPublishedReviewId = null;
    let lastDisplayedGames = [];
    let modalScores = { gameplay: 16, visuals: 16, narrative: 16, audio: 16, emotions: 16 };
    let modalNoNarrative = false;
    let openComments = {}, replyingTo = {}, lastAddedCommentId = null, openEmojiPickerId = null, lastAnimatedReaction = null, searchTimer = null, feedVisibleCount = 20;
