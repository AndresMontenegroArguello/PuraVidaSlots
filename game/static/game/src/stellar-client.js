import {
  BASE_FEE, Contract, Networks, TransactionBuilder, nativeToScVal, rpc, scValToNative,
} from "@stellar/stellar-sdk";
import {
  getAddress, getNetworkDetails, isConnected, requestAccess, signTransaction,
} from "@stellar/varial-sdk";
import { errorMessage, normalizeSpin, normalizeStats } from "./helpers.mjs";

function walletResponse(response) {
  if (response.error) throw new Error(errorMessage(response.error));
  return response;
}

export class GameClient {
  constructor(config) {
    if (config.network !== "TESTNET" || config.networkPassphrase !== Networks.TESTNET) {
      throw new Error("This game only supports Stellar Testnet. Its network configuration needs to be corrected.");
    }
    this.config = config;
    this.server = new rpc.Server(config.rpcUrl);
    this.contract = config.contractId ? new Contract(config.contractId) : null;
  }

  async connect() {
    const connection = walletResponse(await isConnected());
    if (!connection.isConnected) {
      const error = new Error("Varial is not available in this browser tab. Open this same game URL in the browser where Varial is installed, then try again.");
      error.code = "NO_WALLET";
      throw error;
    }
    const access = walletResponse(await requestAccess());
    if (!access.address) throw new Error("Varial did not grant access to an account.");
    await this.verifyWallet(access.address);
    return access.address;
  }

  async verifyWallet(expectedAddress) {
    const address = walletResponse(await getAddress());
    const network = walletResponse(await getNetworkDetails());
    if (address.address !== expectedAddress) {
      throw new Error("The active Varial account changed. Reconnect your wallet before playing.");
    }
    if (network.networkPassphrase !== this.config.networkPassphrase) {
      throw new Error("Switch Varial to Testnet, then reconnect. No Mainnet transaction will be sent.");
    }
  }

  async account(player) {
    try {
      return await this.server.getAccount(player);
    } catch (cause) {
      if (/account.*not found|could not find account/i.test(errorMessage(cause))) {
        const error = new Error("This wallet has not been funded on Testnet yet. Get free test XLM to cover network fees.");
        error.code = "UNFUNDED";
        throw error;
      }
      throw cause;
    }
  }

  async buildCall(player, method) {
    if (!this.contract) throw new Error("The Testnet contract is not configured yet.");
    const account = await this.account(player);
    return new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: this.config.networkPassphrase,
    })
      .addOperation(this.contract.call(method, nativeToScVal(player, { type: "address" })))
      .setTimeout(180)
      .build();
  }

  async simulate(player, method) {
    const transaction = await this.buildCall(player, method);
    const simulation = await this.server.simulateTransaction(transaction);
    if (simulation.error) throw new Error(`The contract could not process this request: ${simulation.error}`);
    if (!simulation.result) throw new Error("The network did not return a contract response.");
    return { transaction, simulation };
  }

  async readStats(player) {
    const { simulation } = await this.simulate(player, "stats");
    return normalizeStats(scValToNative(simulation.result.retval));
  }

  async readLastSpin(player) {
    const { simulation } = await this.simulate(player, "last_spin");
    const result = scValToNative(simulation.result.retval);
    return result == null ? null : normalizeSpin(result);
  }

  async prepareSpin(player) {
    await this.verifyWallet(player);
    const { transaction, simulation } = await this.simulate(player, "spin");
    if (simulation.restorePreamble) {
      throw new Error("Your saved game data needs restoration. The configured RPC needs to support current Testnet restoration before play can continue. Your statistics have not been reset.");
    }
    // SDK assembly preserves simulation's resource and archived-entry restore
    // metadata. Protocol 23+ restores required entries within the invocation.
    // Never expose simulation.result as a real spin: the submitted draw differs.
    const prepared = rpc.assembleTransaction(transaction, simulation).build();
    return {
      transaction: prepared,
      fee: prepared.fee,
      submissionLedger: simulation.latestLedger,
      expiresAt: Number(prepared.timeBounds.maxTime),
    };
  }

  async sign(player, prepared) {
    await this.verifyWallet(player);
    const response = walletResponse(await signTransaction(prepared.transaction.toXDR(), {
      address: player,
      networkPassphrase: this.config.networkPassphrase,
    }));
    if (!response.signedTxXdr) throw new Error("Wallet approval did not return a signed transaction.");
    const signed = TransactionBuilder.fromXDR(response.signedTxXdr, this.config.networkPassphrase);
    const hash = signed.hash().toString("hex");
    if (hash !== prepared.transaction.hash().toString("hex")) {
      throw new Error("The wallet returned a different transaction. Nothing was submitted.");
    }
    await this.verifyWallet(player);
    return { signed, hash };
  }

  async send(player, signed) {
    await this.verifyWallet(player);
    return this.server.sendTransaction(signed);
  }

  async fund(player) {
    await this.verifyWallet(player);
    await this.server.requestAirdrop(player);
  }

  async lookup(hash) {
    return this.server.getTransaction(hash);
  }

  decodeConfirmed(response) {
    if (response.status !== "SUCCESS" || !response.returnValue) {
      throw new Error("The network has not returned a successful spin result.");
    }
    return normalizeSpin(scValToNative(response.returnValue));
  }
}
