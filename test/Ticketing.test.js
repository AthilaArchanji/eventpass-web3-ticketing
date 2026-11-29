const { expect } = require("chai");
const { ethers } = require("hardhat");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

describe("EventFactory and EventTicket", function () {
  let factory;
  let organizer;
  let attendee;
  let other;
  const price = ethers.parseEther("0.1");

  async function createTicketEvent(overrides = {}) {
    const options = {
      name: "Web3 Summit",
      ticketPrice: price,
      maxTickets: 2,
      maxPerUser: 1,
      ...overrides,
    };
    const tx = await factory
      .connect(organizer)
      .createEvent(
        options.name,
        options.ticketPrice,
        options.maxTickets,
        options.maxPerUser
      );
    const receipt = await tx.wait();
    const created = receipt.logs
      .map((log) => {
        try {
          return factory.interface.parseLog(log);
        } catch {
          return null;
        }
      })
      .find((event) => event && event.name === "EventCreated");

    const ticket = await ethers.getContractAt("EventTicket", created.args.eventAddress);
    return { ticket, address: created.args.eventAddress };
  }

  beforeEach(async function () {
    [organizer, attendee, other] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("EventFactory");
    factory = await Factory.deploy();
    await factory.waitForDeployment();
  });

  it("creates an event, emits EventCreated, and lists its address", async function () {
    const tx = factory
      .connect(organizer)
      .createEvent("Web3 Summit", price, 100, 2);

    await expect(tx)
      .to.emit(factory, "EventCreated")
      .withArgs(
        anyValue,
        "Web3 Summit",
        price,
        100,
        organizer.address
      );

    const addresses = await factory.getAllEvents();
    expect(addresses).to.have.length(1);
    const ticket = await ethers.getContractAt("EventTicket", addresses[0]);
    expect(await ticket.organizer()).to.equal(organizer.address);
    expect(await ticket.factory()).to.equal(await factory.getAddress());
  });

  it("sells a ticket at the exact price and enforces the per-user limit", async function () {
    const { ticket } = await createTicketEvent({ maxPerUser: 1 });
    await expect(ticket.connect(attendee).buyTicket({ value: price }))
      .to.emit(ticket, "TicketBought")
      .withArgs(await ticket.getAddress(), attendee.address, 1);

    expect(await ticket.ticketsOwned(attendee.address)).to.equal(1);
    expect(await ticket.ticketsSold()).to.equal(1);
    await expect(
      ticket.connect(attendee).buyTicket({ value: price })
    ).to.be.revertedWith("User ticket limit reached");
  });

  it("rejects an incorrect price and purchases after sellout", async function () {
    const { ticket } = await createTicketEvent({ maxTickets: 1 });

    await expect(
      ticket.connect(attendee).buyTicket({ value: price - 1n })
    ).to.be.revertedWith("Incorrect ticket price");
    await ticket.connect(attendee).buyTicket({ value: price });
    await expect(
      ticket.connect(other).buyTicket({ value: price })
    ).to.be.revertedWith("Event is sold out");
  });

  it("forwards availability, pause, and ticket validation through the factory", async function () {
    const { ticket, address } = await createTicketEvent({
      maxTickets: 3,
      maxPerUser: 2,
    });

    expect(await factory.checkAvailability(address)).to.equal(3);
    await ticket.connect(attendee).buyTicket({ value: price });
    expect(await factory.checkAvailability(address)).to.equal(2);

    await factory.connect(organizer).toggleEventPauseViaFactory(address);
    expect(await ticket.isPaused()).to.equal(true);
    await expect(
      ticket.connect(other).buyTicket({ value: price })
    ).to.be.revertedWith("Event is paused");
    await factory.connect(organizer).toggleEventPauseViaFactory(address);
    expect(await ticket.isPaused()).to.equal(false);

    await expect(
      factory
        .connect(other)
        .validateTicketViaFactory(address, attendee.address)
    ).to.be.revertedWith("Not event organizer");
    await expect(
      ticket.connect(other).validateTicket(attendee.address)
    ).to.be.revertedWith("Not organizer or factory");

    await expect(
      factory
        .connect(organizer)
        .validateTicketViaFactory(address, attendee.address)
    )
      .to.emit(ticket, "TicketValidated")
      .withArgs(address, attendee.address);
    expect(await ticket.hasCheckedIn(attendee.address)).to.equal(true);
    await expect(
      factory
        .connect(organizer)
        .validateTicketViaFactory(address, attendee.address)
    ).to.be.revertedWith("Ticket already checked in");
  });
});
