# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

What the integration handles:

- **Secrets**: the administration password of the router, stored by Gladys in
  the integration configuration. It never leaves the container in clear: the
  login sends `sha(nonce + sha(password + key))`, as the web interface does.
  The session token (`stok`) lives in memory only. Neither is ever logged.
- **`/data`**: one file, `miwifi-state.json`, with the MAC addresses already
  seen on the network and their first-seen date (for the "unknown device
  connected" trigger). No password, no token.
- **Network**: plain HTTP to the local address of the router only (the MiWiFi
  web interface has no local HTTPS). The WAN details of the router may contain
  the PPPoE user and password: the integration keeps only the WAN state, its
  address and its type.
- **Command**: the reboot of the router, only when "Allow commands" is ticked.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and the Xiaomi router and firmware.
