// Copyright (C) 2026 Dev Maniac's
// SPDX-License-Identifier: AGPL-3.0-or-later
package br.com.devmaniacs.firmopolis;

/**
 * Delegação de notificações da TWA: o Chrome entrega ao app os avisos do Web Push do site (o mesmo /api/push do PWA),
 * que saem como notificações do Firmópolis, com o ícone e a permissão POST_NOTIFICATIONS do app. No Android 13+, o
 * pedido de permissão do site (Notification.requestPermission) vira o pedido do sistema, pela
 * NotificationPermissionRequestActivity do androidbrowserhelper.
 */
public class DelegationService extends com.google.androidbrowserhelper.trusted.DelegationService {
}
