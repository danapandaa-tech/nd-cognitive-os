const concept = document.getElementById('indigo-concept');

if (concept) {
  const workspaces = {
    today: { title: 'Today', kicker: 'Daily field' },
    reflect: { title: 'Reflect', kicker: 'Inner archive' },
    practice: { title: 'Practice', kicker: 'Living rhythm' },
    profile: { title: 'Profile', kicker: 'Personal constellation' }
  };

  const archetypes = {
    visionary: {
      name: 'Visionary',
      tagline: 'See possibilities others miss.',
      today: 'Notice the possibility that keeps returning. Give it one small, visible form before the day becomes noisy.',
      reflect: 'What possibility feels more honest than the plan you inherited?',
      practice: 'Choose one experiment that lets a possibility become tangible today.',
      intention: 'Give one possibility a prototype.',
      profile: 'You notice the door before the room is finished. Your practice is to give intuition enough structure to become shareable.'
    },
    healer: {
      name: 'Healer',
      tagline: 'Bring comfort and transformation.',
      today: 'Notice where care is being requested—including from yourself. Offer presence before reaching for a solution.',
      reflect: 'What would comfort look like if it did not require you to abandon your own needs?',
      practice: 'Choose one act of care that restores rather than depletes you.',
      intention: 'Let care include your own boundaries.',
      profile: 'You notice what softens a room and what helps it mend. Your practice is to offer care without making yourself disappear.'
    },
    maverick: {
      name: 'Maverick',
      tagline: 'Forge your own path.',
      today: 'Question one automatic rule. Keep what is useful, and redirect the energy spent performing a path that is not yours.',
      reflect: 'Which expectation are you ready to outgrow, and what becomes possible without it?',
      practice: 'Choose one deliberate departure from an inherited routine.',
      intention: 'Trade one “should” for an honest choice.',
      profile: 'You notice where convention has confused itself with truth. Your practice is to make independence purposeful rather than merely reactive.'
    },
    explorer: {
      name: 'Explorer',
      tagline: 'Seek truth and adventure.',
      today: 'Follow the question that makes the world feel larger. Let curiosity lead before certainty closes the map.',
      reflect: 'Where is your curiosity asking you to go before you feel fully ready?',
      practice: 'Choose one unfamiliar route, idea, or question to meet with attention.',
      intention: 'Follow one question beyond the familiar.',
      profile: 'You notice the horizon inside the ordinary. Your practice is to stay open to discovery without mistaking restlessness for direction.'
    }
  };

  const tabs = [...concept.querySelectorAll('[role="tab"]')];
  const panels = [...concept.querySelectorAll('[role="tabpanel"]')];
  const stageTitle = concept.querySelector('#concept-stage-title');
  const stageKicker = concept.querySelector('#concept-stage-kicker');

  function activateWorkspace(name) {
    const workspace = workspaces[name];
    if (!workspace) return;

    tabs.forEach((tab) => {
      const selected = tab.id === `concept-tab-${name}`;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });

    panels.forEach((panel) => {
      panel.hidden = panel.id !== `concept-panel-${name}`;
    });

    stageTitle.textContent = workspace.title;
    stageKicker.textContent = workspace.kicker;
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      activateWorkspace(tab.id.replace('concept-tab-', ''));
    });

    tab.addEventListener('keydown', (event) => {
      let nextIndex = null;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + tabs.length) % tabs.length;
      if (event.key === 'Home') nextIndex = 0;
      if (event.key === 'End') nextIndex = tabs.length - 1;
      if (nextIndex === null) return;

      event.preventDefault();
      const nextTab = tabs[nextIndex];
      activateWorkspace(nextTab.id.replace('concept-tab-', ''));
      nextTab.focus();
    });
  });

  const lensButtons = [...concept.querySelectorAll('[data-lens]')];
  const lensStatus = concept.querySelector('#concept-lens-status');

  function selectArchetype(key) {
    const archetype = archetypes[key];
    if (!archetype) return;

    concept.dataset.archetype = key;
    lensButtons.forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.lens === key));
    });

    concept.querySelectorAll('[data-lens-name]').forEach((element) => {
      element.textContent = archetype.name;
    });
    concept.querySelectorAll('[data-lens-tagline]').forEach((element) => {
      element.textContent = archetype.tagline;
    });
    concept.querySelectorAll('[data-lens-copy]').forEach((element) => {
      const copy = archetype[element.dataset.lensCopy];
      if (copy) element.textContent = copy;
    });

    lensStatus.textContent = `${archetype.name} selected`;
  }

  lensButtons.forEach((button) => {
    button.addEventListener('click', () => selectArchetype(button.dataset.lens));
  });
}
