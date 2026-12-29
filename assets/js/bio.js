/* Show an individual and their publications using the shared data and list. */
(() => {
  'use strict';

  async function initialiseBiographyPage() {
    const status = document.getElementById('individual-status');
    const details = document.getElementById('individual-details');
    const listRoot = document.getElementById('individual-publications');
    const listStatus = document.getElementById('publication-list-status');
    const id = (new URLSearchParams(window.location.search).get('id') || '').trim();

    if (!id) {
      status.textContent = 'No individual ID was provided.';
      return;
    }

    let individuals;
    try {
      individuals = await window.OEBardIndividualsReady;
    } catch (error) {
      console.error('Could not load individuals:', error);
      status.textContent = 'Individual data could not be loaded.';
      return;
    }

    if (!Array.isArray(individuals)) {
      status.textContent = 'Individual data could not be loaded.';
      return;
    }

    const person = individuals.find(individual => individual.id === id);
    if (!person) {
      status.textContent = `Individual ${id} was not found.`;
      return;
    }

    document.getElementById('individual-name').textContent = person.name;
    document.getElementById('individual-id').textContent = person.id;
    document.title = `${person.name} | OE-BaRD`;
    status.hidden = true;
    details.hidden = false;

    let publications;
    try {
      publications = await window.OEBardPublicationsReady;
    } catch (error) {
      console.error('Could not load publications:', error);
      listStatus.textContent = 'Publications could not be loaded.';
      return;
    }

    if (!publications) {
      listStatus.textContent = 'Publications could not be loaded.';
      return;
    }

    if (!window.OEBardPublicationList) {
      listStatus.textContent = 'The publication list could not be loaded.';
      return;
    }

    /* Each grouped publication appears once, even if several roles match. */
    const roles = ['authorID', 'editorID', 'translatorID', 'contributorID'];
    const matches = Array.from(publications.entries()).filter(([, rows]) =>
      rows.some(row => roles.some(role => (row[role] || '').trim() === id))
    );

    const list = window.OEBardPublicationList.create({
      root: listRoot,
      publications,
      individuals,
      statusSuffix: '.'
    });

    list.setEntries(matches);
  }

  initialiseBiographyPage();
})();