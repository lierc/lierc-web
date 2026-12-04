// The part after a sidebar row's name: "@network" for a private chat when
// there are two or more networks (networks: how many), so chats on
// different networks can be told apart; "" otherwise. network is the
// connection's alias, else its host.
export function nav_suffix(type, network, networks) {
  return type == "private" && network && networks >= 2 ? `@${network}` : "";
}
