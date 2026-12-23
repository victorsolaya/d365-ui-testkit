const toError = (error: unknown): Error | undefined => {
    if (error === undefined || error === null) {
        return undefined;
    }

    if (error instanceof Error) {
        // Playwright puts the stack trace of the page into the message
        error.message = error.message.replace(/^page\.evaluate: (?:Error: )?/, "").replace(/\n\s+at .*$/s, "");

        return error;
    }

    if (typeof error === "string") {
        return new Error(error);
    }

    // Xrm rejects with plain objects such as { errorCode, title, message }
    const candidate = error as { title?: unknown; message?: unknown };
    const parts = [candidate.title, candidate.message].filter(p => typeof p === "string" && p.length > 0);

    if (parts.length) {
        return new Error(parts.join(" - "));
    }

    try {
        return new Error(JSON.stringify(error));
    }
    catch {
        return new Error(String(error));
    }
};

/**
 * Error which adds context to an error that was caught, without losing the original message and stack trace.
 * The original error is available as `cause`.
 */
export class RethrownError extends Error {
    constructor(message: string, error?: unknown) {
        const cause = toError(error);

        super(cause ? `${message}: ${cause.message}` : message, cause ? { cause } : undefined);

        this.name = "RethrownError";

        if (cause?.stack) {
            this.stack = `${this.stack}\nCaused by: ${cause.stack}`;
        }
    }
}
