/* SPDX-License-Identifier: MIT */

const AddonName = browser.runtime.getManifest().name;

// When called from a popup, this is the tab for which the popup was opened.
export async function getCurrentTabId () {
    const tabs = await browser.tabs.query({
        active: true,
        currentWindow: true,
    });

    if (tabs.length !== 1) {
        console.warn(`[${AddonName}] Did not find single active tab for current window (found ${tabs.length})`);
    }

    return tabs[0].id;
}
