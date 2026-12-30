/* SPDX-License-Identifier: MIT */

import { getPatchInfo } from "./requests.js";
import { getStateColor } from "./states.js";
import { findPatchworkInstance } from "./patches.js";

const AddonName = browser.runtime.getManifest().name;

// Several messages can be displayed at the same time, in different tabs or
// windows. Map each tab ID to a promise for the metadata of its message.
const patchMetaData = new Map();

function getMessageId (msgFull) {
    const msgId = msgFull.headers?.["message-id"]?.[0];
    // ID is enclosed in angular brackets, trim them.
    return msgId.substring(1, msgId.length - 1);
}

function updateActionBadge (tabId, state) {
    browser.messageDisplayAction.setBadgeText({
        tabId,
        text: state.substring(0, 3) + (state.length > 3 ? "." : ""),
    });
    browser.messageDisplayAction.setBadgeBackgroundColor({
        tabId,
        color: getStateColor(state),
    });
}

function clearActionBadge (tabId) {
    browser.messageDisplayAction.setBadgeText({
        tabId,
        text: null,
    });
    browser.messageDisplayAction.setBadgeBackgroundColor({
        tabId,
        color: null,
    });
}

// Return the metadata for the patch, or a falsy value if the message is not a
// patch or if we failed to retrieve the information.
async function retrievePatchMetaData (message) {
    const coverLetterRegex = / 0+\//;

    const msgFull = await browser.messages.getFull(message.id);

    const patchwork = await findPatchworkInstance(message, msgFull);
    if (!patchwork) {
        return null;
    }

    const msgId = getMessageId(msgFull);

    // message.subject trims the "Re: " prefix, get real subject from msgFull.
    const subject = msgFull.headers.subject[0];

    return getPatchInfo(patchwork, msgId, coverLetterRegex.test(subject));
}

// Update the action button for the tab displaying the message:
// - Enable or disable it, based on whether we found a patch for the message.
// - Update the badge, based on patch state.
async function updateActionForMsg (tab, message) {
    clearActionBadge(tab.id);

    const promise = retrievePatchMetaData(message).catch(reason => {
        console.warn(`[${AddonName}] Failed to process message: ${reason}`);
        return null;
    });
    // Do this before waiting for the result, so that the popup never gets the
    // metadata for the message previously displayed in this tab.
    patchMetaData.set(tab.id, promise);

    const metaData = await promise;

    // Another message was displayed in this tab, or the tab was closed, while
    // we were waiting: this result is outdated.
    if (patchMetaData.get(tab.id) !== promise) {
        return;
    }

    if (!metaData) {
        browser.messageDisplayAction.disable(tab.id);
        return;
    }
    browser.messageDisplayAction.enable(tab.id);

    // Cover letters do not return state. Update for regular patches.
    if (metaData.state) {
        updateActionBadge(tab.id, metaData.state);
    }
}

function handlePopupMessage (m) {
    switch (m.cmd) {
    case "pleaseGiveTheData":
        // Returning a promise sends its result as the response.
        return patchMetaData.get(m.tabId);
    default:
    }
}

// Whenever a message is displayed, update the action button.
// This includes sending an API request to get patch state for the badge.
browser.messageDisplay.onMessageDisplayed.addListener(updateActionForMsg);
// When the popup opens and asks for data, process its request.
browser.runtime.onMessage.addListener(handlePopupMessage);
// Forget about the patch when its tab is closed.
browser.tabs.onRemoved.addListener(tabId => patchMetaData.delete(tabId));
